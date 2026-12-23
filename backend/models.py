"""Database models.

Curriculum content comes from two origins, always kept distinguishable:
- "staff": created by admins/professors (upload or manual entry);
- "ai_draft": the built-in library (backend/seed/), written by an AI assistant from the
  official CNEEBAC exam framework. It is ALWAYS shown as "rédigé par IA, non vérifié"
  until a professor verifies it (verified=True, verified_by_id set).
"""
import json
from datetime import datetime, timezone

from sqlalchemy.orm import declared_attr

from .extensions import db


def utcnow():
    return datetime.now(timezone.utc)


def split_csv(text: str | None) -> list[str]:
    return [p.strip() for p in (text or "").split(",") if p.strip()]


def lines(text: str) -> list[str]:
    return [ln.strip() for ln in (text or "").splitlines() if ln.strip()]


def verifier_name(user) -> str | None:
    return (user.full_name or user.username) if user else None


ORIGINS = ("staff", "ai_draft")


class TimestampMixin:
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = db.Column(db.DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class AdminUser(TimestampMixin, db.Model):
    """LEGACY (v1-v3). Kept so old databases stay intact; migrated into `User` (role super_admin)."""
    id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.String(80), unique=True, nullable=False)
    password_hash = db.Column(db.String(255), nullable=False)


# v13: + moderator and content_editor. They share the professor's rank for the management
# hierarchy (an admin manages them, they manage nobody), but their PERMISSIONS are an explicit
# list (permissions.ROLE_GRANTS), not "everything a professor can do".
ROLES = ("student", "professor", "moderator", "content_editor", "admin", "super_admin")
ROLE_RANK = {"student": 0, "professor": 1, "moderator": 1, "content_editor": 1, "admin": 2, "super_admin": 3}
ROLE_LABELS = {"student": "Élève", "professor": "Professeur", "moderator": "Modérateur",
               "content_editor": "Éditeur de contenu", "admin": "Administrateur",
               "super_admin": "Super administrateur"}


class User(TimestampMixin, db.Model):
    """Every account: students, professors, admins. Role decides permissions (see permissions.py).

    Massar: we only store the student's public Massar CODE, optionally, as an unverified
    identifier. We never ask for, store or transmit a Massar password.
    """
    id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.String(80), unique=True, nullable=False, index=True)
    email = db.Column(db.String(255), unique=True, nullable=True, index=True)
    password_hash = db.Column(db.String(255), nullable=True)   # NULL until an invite is accepted
    role = db.Column(db.String(20), nullable=False, default="student", index=True)
    full_name = db.Column(db.String(160), nullable=False, default="")
    is_active = db.Column(db.Boolean, nullable=False, default=True)   # False = blocked
    # Bumped on password change/reset, block, or "log out everywhere": invalidates sessions.
    session_version = db.Column(db.Integer, nullable=False, default=1)
    last_login_at = db.Column(db.DateTime(timezone=True), nullable=True)

    # Student profile
    school = db.Column(db.String(160), nullable=False, default="")
    level = db.Column(db.String(60), nullable=False, default="2BAC SVT")
    class_name = db.Column(db.String(60), nullable=False, default="")
    massar_code = db.Column(db.String(20), nullable=True, unique=True)

    # Professor profile
    subject = db.Column(db.String(120), nullable=False, default="")
    bio = db.Column(db.Text, nullable=False, default="")
    contact_email = db.Column(db.String(255), nullable=False, default="")
    phone = db.Column(db.String(40), nullable=False, default="")
    photo_filename = db.Column(db.String(80), nullable=True)
    assigned_modules = db.Column(db.Text, nullable=False, default="")   # comma-separated (for now)
    assigned_classes = db.Column(db.Text, nullable=False, default="")

    # v8 security
    email_verified_at = db.Column(db.DateTime(timezone=True), nullable=True)
    totp_secret = db.Column(db.String(64), nullable=True)          # base32, only once 2FA is set up
    totp_enabled = db.Column(db.Boolean, nullable=False, default=False)
    totp_last_step = db.Column(db.Integer, nullable=False, default=0)   # blocks replay of a used code
    recovery_codes = db.Column(db.Text, nullable=False, default="")    # JSON list of SHA-256 hashes
    failed_logins = db.Column(db.Integer, nullable=False, default=0)
    locked_until = db.Column(db.DateTime(timezone=True), nullable=True)
    password_changed_at = db.Column(db.DateTime(timezone=True), nullable=True)
    # v8 profiles
    cover_filename = db.Column(db.String(80), nullable=True)
    profile_json = db.Column(db.Text, nullable=False, default="{}")         # validated customisation
    profile_visibility = db.Column(db.String(12), nullable=False, default="classmates")   # public|classmates|private
    leaderboard_hidden = db.Column(db.Boolean, nullable=False, default=False)            # v8 SVT Points: opt out of rankings
    # v8 messaging presence
    last_seen_at = db.Column(db.DateTime(timezone=True), nullable=True)
    last_seen_visibility = db.Column(db.String(10), nullable=False, default="contacts")   # everyone|contacts|nobody
    notify_json = db.Column(db.Text, nullable=False, default="{}")     # notification preferences (services/notify.py)
    chat_wallpaper = db.Column(db.String(80), nullable=True)           # v9.1: my own chat background (re-encoded JPEG)
    # v11 (Ilmova): the student's BAC branch (bac_branch.slug) and the subjects a professor teaches
    branch = db.Column(db.String(20), nullable=False, default="")
    subject_slugs = db.Column(db.String(120), nullable=False, default="")   # comma-separated subject slugs; "" = any
    # v13: per-account permission changes on top of the role: {"grant": [...], "revoke": [...]}
    perm_overrides = db.Column(db.Text, nullable=False, default="{}")
    suspended_until = db.Column(db.DateTime(timezone=True), nullable=True)   # v13: temporary suspension
    suspension_reason = db.Column(db.String(255), nullable=False, default="")

    @property
    def is_suspended(self) -> bool:
        if not self.suspended_until:
            return False
        until = self.suspended_until if self.suspended_until.tzinfo else self.suspended_until.replace(tzinfo=timezone.utc)
        return until > utcnow()

    def overrides(self) -> dict:
        try:
            raw = json.loads(self.perm_overrides or "{}")
        except ValueError:
            raw = {}
        return {"grant": [p for p in raw.get("grant", []) if isinstance(p, str)],
                "revoke": [p for p in raw.get("revoke", []) if isinstance(p, str)]}

    def set_password(self, password: str) -> None:
        from .services.passwords import hash_password
        self.password_hash = hash_password(password)
        self.password_changed_at = utcnow()

    def check_password(self, password: str) -> bool:
        from .services.passwords import verify_password
        return verify_password(self.password_hash, password)

    @property
    def rank(self) -> int:
        return ROLE_RANK.get(self.role, 0)

    def to_dict(self, private: bool = False) -> dict:
        data = {
            "id": self.id, "username": self.username, "full_name": self.full_name, "role": self.role,
            "role_label": ROLE_LABELS.get(self.role, self.role), "school": self.school,
            "subject": self.subject, "bio": self.bio,
            "photo_url": f"/api/users/{self.id}/photo?v={self.photo_filename[:8]}" if self.photo_filename else None,
            "cover_url": f"/api/users/{self.id}/cover?v={self.cover_filename[:8]}" if self.cover_filename else None,
            "assigned_modules": [m for m in self.assigned_modules.split(",") if m.strip()],
            "subjects": [m for m in (self.subject_slugs or "").split(",") if m.strip()],
        }
        if private:
            data.update(
                email=self.email, is_active=self.is_active, level=self.level, class_name=self.class_name,
                massar_code=self.massar_code, contact_email=self.contact_email, phone=self.phone,
                assigned_classes=[c for c in self.assigned_classes.split(",") if c.strip()],
                branch=self.branch or "",
                invite_pending=self.password_hash is None,
                email_verified=bool(self.email_verified_at), totp_enabled=bool(self.totp_enabled),
                profile_visibility=self.profile_visibility,
                last_login_at=self.last_login_at.isoformat() if self.last_login_at else None,
                perm_overrides=self.overrides(),
                suspended_until=self.suspended_until.isoformat() if self.suspended_until else None,
                suspension_reason=self.suspension_reason or "",
                created_at=self.created_at.isoformat() if self.created_at else None,
            )
        return data


class LoginEvent(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"), nullable=True, index=True)
    identifier = db.Column(db.String(255), nullable=False, default="")  # what was typed (for failed attempts)
    success = db.Column(db.Boolean, nullable=False)
    reason = db.Column(db.String(60), nullable=False, default="")
    ip = db.Column(db.String(64), nullable=False, default="")
    user_agent = db.Column(db.String(255), nullable=False, default="")
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False, index=True)

    def to_dict(self):
        return {"id": self.id, "success": self.success, "reason": self.reason, "ip": self.ip,
                "user_agent": self.user_agent, "identifier": self.identifier,
                "created_at": self.created_at.isoformat()}


class AuditLog(db.Model):
    """Append-only record of every sensitive action (who, what, on what, from where)."""
    id = db.Column(db.Integer, primary_key=True)
    actor_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="SET NULL"), nullable=True, index=True)
    actor_label = db.Column(db.String(160), nullable=False, default="")   # survives account deletion
    action = db.Column(db.String(60), nullable=False, index=True)
    target_type = db.Column(db.String(40), nullable=False, default="")
    target_id = db.Column(db.Integer, nullable=True)
    target_label = db.Column(db.String(255), nullable=False, default="")
    details = db.Column(db.Text, nullable=False, default="")
    ip = db.Column(db.String(64), nullable=False, default="")
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False, index=True)

    def to_dict(self):
        return {"id": self.id, "actor_id": self.actor_id, "actor": self.actor_label, "action": self.action,
                "target_type": self.target_type, "target_id": self.target_id, "target": self.target_label,
                "details": self.details, "ip": self.ip, "created_at": self.created_at.isoformat()}


class AuthToken(db.Model):
    """One-time tokens for password reset and professor invitations. Only a hash is stored."""
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    purpose = db.Column(db.String(20), nullable=False)   # "reset" | "invite"
    token_hash = db.Column(db.String(64), nullable=False, unique=True)
    expires_at = db.Column(db.DateTime(timezone=True), nullable=False)
    used_at = db.Column(db.DateTime(timezone=True), nullable=True)
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)


class OwnedMixin:
    """Who created a piece of content. Professors may only edit their own items."""
    created_by_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="SET NULL"), nullable=True)


class Chapter(OwnedMixin, TimestampMixin, db.Model):
    DOMAINS = ("biologie", "geologie", "math", "pc", "anglais", "philo", "general")   # v11: + other subjects

    id = db.Column(db.Integer, primary_key=True)
    domain = db.Column(db.String(20), nullable=False, default="biologie")
    title = db.Column(db.String(255), nullable=False)
    position = db.Column(db.Integer, nullable=False, default=0)
    published = db.Column(db.Boolean, nullable=False, default=False)
    unit_id = db.Column(db.Integer, db.ForeignKey("unit.id"), nullable=True)
    title_ar = db.Column(db.String(255), nullable=False, default="")
    slug = db.Column(db.String(80), nullable=True, unique=True)
    origin = db.Column(db.String(20), nullable=False, default="staff")
    subject_id = db.Column(db.Integer, db.ForeignKey("subject.id"), nullable=True, index=True)   # v11
    branches = db.Column(db.String(120), nullable=False, default="")   # v11: "" = same as its unit
    lessons = db.relationship("Lesson", back_populates="chapter", order_by="Lesson.position")
    unit = db.relationship("Unit", back_populates="chapters")

    def to_dict(self, include_lessons=False, only_published=True):
        data = {
            "id": self.id, "domain": self.domain, "title": self.title,
            "position": self.position, "published": self.published,
            "unit_id": self.unit_id, "title_ar": self.title_ar, "origin": self.origin, "slug": self.slug,
            "subject_id": self.subject_id, "branches": split_csv(self.branches),
        }
        if include_lessons:
            data["lessons"] = [
                lesson.to_dict(brief=True) for lesson in self.lessons
                if not only_published or lesson.published
            ]
        return data


class Lesson(OwnedMixin, TimestampMixin, db.Model):
    id = db.Column(db.Integer, primary_key=True)
    chapter_id = db.Column(db.Integer, db.ForeignKey("chapter.id"), nullable=True)
    title = db.Column(db.String(255), nullable=False)
    content = db.Column(db.Text, nullable=False, default="")
    summary = db.Column(db.Text, nullable=False, default="")
    position = db.Column(db.Integer, nullable=False, default=0)
    verified = db.Column(db.Boolean, nullable=False, default=False)
    published = db.Column(db.Boolean, nullable=False, default=False)
    source_note = db.Column(db.String(500), nullable=False, default="")
    slug = db.Column(db.String(80), nullable=True, unique=True)
    origin = db.Column(db.String(20), nullable=False, default="staff")
    title_ar = db.Column(db.String(255), nullable=False, default="")
    key_points = db.Column(db.Text, nullable=False, default="")       # one per line
    common_mistakes = db.Column(db.Text, nullable=False, default="")  # one per line
    explanation_ar = db.Column(db.Text, nullable=False, default="")
    explanation_darija = db.Column(db.Text, nullable=False, default="")
    verified_by_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="SET NULL"), nullable=True)
    publish_at = db.Column(db.DateTime(timezone=True), nullable=True)   # v10.2 scheduled publication
    chapter = db.relationship("Chapter", back_populates="lessons")
    verified_by = db.relationship("User", foreign_keys=[verified_by_id])

    def to_dict(self, brief=False):
        data = {
            "id": self.id, "chapter_id": self.chapter_id, "title": self.title,
            "verified": self.verified, "published": self.published, "position": self.position,
            "created_by_id": self.created_by_id, "origin": self.origin, "title_ar": self.title_ar, "slug": self.slug,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
            "publish_at": self.publish_at.isoformat() if self.publish_at else None,
        }
        if not brief:
            data.update(content=self.content, summary=self.summary, source_note=self.source_note,
                        chapter=self.chapter.title if self.chapter else None,
                        key_points=lines(self.key_points), common_mistakes=lines(self.common_mistakes),
                        explanation_ar=self.explanation_ar, explanation_darija=self.explanation_darija,
                        verified_by=verifier_name(self.verified_by))
        return data


class Document(OwnedMixin, TimestampMixin, db.Model):
    KINDS = ("cours", "examen", "exercice", "autre")
    STATUSES = ("processing", "ready", "failed")

    id = db.Column(db.Integer, primary_key=True)
    title = db.Column(db.String(255), nullable=False)
    original_filename = db.Column(db.String(255), nullable=False)
    stored_filename = db.Column(db.String(255), nullable=False, unique=True)
    kind = db.Column(db.String(20), nullable=False, default="cours")
    lesson_id = db.Column(db.Integer, db.ForeignKey("lesson.id"), nullable=True)
    page_count = db.Column(db.Integer, nullable=False, default=0)
    status = db.Column(db.String(20), nullable=False, default="processing")
    error = db.Column(db.Text, nullable=True)
    verified = db.Column(db.Boolean, nullable=False, default=False)
    published = db.Column(db.Boolean, nullable=False, default=False)
    subject_slug = db.Column(db.String(20), nullable=False, default="svt")   # v11
    # v13: PDF library
    VISIBILITIES = ("public", "members")
    LANGUAGES = ("fr", "ar", "en", "mixed")
    description = db.Column(db.Text, nullable=False, default="")
    language = db.Column(db.String(10), nullable=False, default="fr")
    level = db.Column(db.String(40), nullable=False, default="2BAC")
    branches = db.Column(db.String(120), nullable=False, default="")          # "" = all branches
    chapter_id = db.Column(db.Integer, db.ForeignKey("chapter.id", ondelete="SET NULL"), nullable=True, index=True)
    visibility = db.Column(db.String(10), nullable=False, default="public")    # public | members (logged in)
    file_size = db.Column(db.Integer, nullable=False, default=0)
    cover_filename = db.Column(db.String(80), nullable=True)
    scanned = db.Column(db.Boolean, nullable=False, default=False)
    view_count = db.Column(db.Integer, nullable=False, default=0)
    download_count = db.Column(db.Integer, nullable=False, default=0)
    exercise_id = db.Column(db.Integer, db.ForeignKey("exercise.id", ondelete="SET NULL"), nullable=True)
    bac_exam_id = db.Column(db.Integer, db.ForeignKey("bac_exam.id", ondelete="SET NULL"), nullable=True)
    lesson = db.relationship("Lesson")
    chapter = db.relationship("Chapter", foreign_keys=[chapter_id])
    chunks = db.relationship("Chunk", back_populates="document", cascade="all, delete-orphan")

    def to_dict(self):
        return {
            "id": self.id, "title": self.title, "original_filename": self.original_filename,
            "kind": self.kind, "lesson_id": self.lesson_id, "created_by_id": self.created_by_id,
            "lesson": self.lesson.title if self.lesson else None, "subject": self.subject_slug or "svt",
            "page_count": self.page_count, "status": self.status, "error": self.error,
            "verified": self.verified, "published": self.published,
            "chunk_count": len(self.chunks),
            "created_at": self.created_at.isoformat() if self.created_at else None,
            # v13
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
            "description": self.description or "", "language": self.language or "fr", "level": self.level or "",
            "branches": split_csv(self.branches), "doc_chapter_id": self.chapter_id,
            "doc_chapter": self.chapter.title if self.chapter else None,
            "visibility": self.visibility or "public", "file_size": self.file_size or 0,
            "cover_url": f"/api/documents/{self.id}/cover" if self.cover_filename else None,
            "scanned": bool(self.scanned), "view_count": self.view_count or 0,
            "download_count": self.download_count or 0, "exercise_id": self.exercise_id,
            "bac_exam_id": self.bac_exam_id,
        }


class Chunk(db.Model):
    """A retrievable passage. Belongs to either an uploaded document or a manual lesson."""
    id = db.Column(db.Integer, primary_key=True)
    document_id = db.Column(db.Integer, db.ForeignKey("document.id"), nullable=True, index=True)
    lesson_id = db.Column(db.Integer, db.ForeignKey("lesson.id"), nullable=True, index=True)
    page = db.Column(db.Integer, nullable=True)
    position = db.Column(db.Integer, nullable=False, default=0)
    text = db.Column(db.Text, nullable=False)
    document = db.relationship("Document", back_populates="chunks")


class Term(OwnedMixin, TimestampMixin, db.Model):
    id = db.Column(db.Integer, primary_key=True)
    term_fr = db.Column(db.String(255), nullable=False)
    term_ar = db.Column(db.String(255), nullable=False, default="")
    definition = db.Column(db.Text, nullable=False, default="")
    simple_explanation = db.Column(db.Text, nullable=False, default="")
    related = db.Column(db.String(500), nullable=False, default="")
    example = db.Column(db.Text, nullable=False, default="")
    lesson_id = db.Column(db.Integer, db.ForeignKey("lesson.id"), nullable=True)
    verified = db.Column(db.Boolean, nullable=False, default=False)
    published = db.Column(db.Boolean, nullable=False, default=False)
    origin = db.Column(db.String(20), nullable=False, default="staff")
    verified_by_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="SET NULL"), nullable=True)
    lesson = db.relationship("Lesson")

    def to_dict(self):
        return {
            "id": self.id, "term_fr": self.term_fr, "origin": self.origin, "term_ar": self.term_ar,
            "definition": self.definition, "simple_explanation": self.simple_explanation,
            "related": [r.strip() for r in self.related.split(",") if r.strip()], "example": self.example or "",
            "lesson_id": self.lesson_id, "lesson": self.lesson.title if self.lesson else None,
            "chapter_id": self.lesson.chapter_id if self.lesson else None,
            "chapter": self.lesson.chapter.title if self.lesson and self.lesson.chapter else None,
            "unit_id": self.lesson.chapter.unit_id if self.lesson and self.lesson.chapter else None,
            "verified": self.verified, "published": self.published, "created_by_id": self.created_by_id,
        }


class UsageLog(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False, index=True)
    model = db.Column(db.String(255), nullable=True)
    mode = db.Column(db.String(40), nullable=True)
    prompt_tokens = db.Column(db.Integer, nullable=False, default=0)
    completion_tokens = db.Column(db.Integer, nullable=False, default=0)
    latency_ms = db.Column(db.Integer, nullable=False, default=0)
    status = db.Column(db.String(20), nullable=False)  # ok | error | fallback
    error = db.Column(db.Text, nullable=True)
    source_count = db.Column(db.Integer, nullable=False, default=0)
    feature = db.Column(db.String(40), nullable=False, default="tutor")     # v13: tutor | lesson_gen | exam_gen | philo...
    user_id = db.Column(db.Integer, nullable=True, index=True)               # v13 (no FK: logs outlive accounts)

    def to_dict(self):
        return {
            "feature": self.feature or "tutor", "user_id": self.user_id,
            "id": self.id, "created_at": self.created_at.isoformat(), "model": self.model,
            "mode": self.mode, "prompt_tokens": self.prompt_tokens,
            "completion_tokens": self.completion_tokens, "latency_ms": self.latency_ms,
            "status": self.status, "error": self.error, "source_count": self.source_count,
        }


class Setting(db.Model):
    """Admin-editable key/value settings (e.g. preferred free models)."""
    key = db.Column(db.String(80), primary_key=True)
    value = db.Column(db.Text, nullable=False, default="")

    @staticmethod
    def get(key: str, default: str = "") -> str:
        row = db.session.get(Setting, key)
        return row.value if row else default

    @staticmethod
    def put(key: str, value: str) -> None:
        row = db.session.get(Setting, key) or Setting(key=key)
        row.value = value
        db.session.add(row)


# --------------------------------------------------------------------------- v5: library

class Unit(TimestampMixin, db.Model):
    """A domain ("unité") of the official programme, e.g. "Immunologie" (≈17 % of the exam)."""
    id = db.Column(db.Integer, primary_key=True)
    slug = db.Column(db.String(80), nullable=False, unique=True)
    position = db.Column(db.Integer, nullable=False, default=0)
    domain = db.Column(db.String(20), nullable=False, default="biologie")
    title = db.Column(db.String(255), nullable=False)
    title_ar = db.Column(db.String(255), nullable=False, default="")
    exam_weight = db.Column(db.Integer, nullable=True)   # % of the national exam, per the framework
    source_ref = db.Column(db.String(500), nullable=False, default="")
    published = db.Column(db.Boolean, nullable=False, default=True)
    subject_id = db.Column(db.Integer, db.ForeignKey("subject.id"), nullable=True, index=True)   # v11
    branches = db.Column(db.String(120), nullable=False, default="")   # v11: comma-separated branch slugs; "" = every branch of the subject
    semester = db.Column(db.Integer, nullable=True)                     # v13: 1 or 2, None = whole year
    level = db.Column(db.String(40), nullable=False, default="2BAC")    # v13
    chapters = db.relationship("Chapter", back_populates="unit", order_by="Chapter.position")

    def to_dict(self):
        return {"id": self.id, "slug": self.slug, "position": self.position, "domain": self.domain,
                "title": self.title, "title_ar": self.title_ar, "exam_weight": self.exam_weight,
                "source_ref": self.source_ref, "published": self.published, "subject_id": self.subject_id,
                "branches": split_csv(self.branches), "semester": self.semester, "level": self.level or "2BAC"}


class ReviewableMixin(OwnedMixin):
    origin = db.Column(db.String(20), nullable=False, default="staff")
    verified = db.Column(db.Boolean, nullable=False, default=False)
    published = db.Column(db.Boolean, nullable=False, default=False)

    @declared_attr
    def verified_by_id(cls):
        return db.Column(db.Integer, db.ForeignKey("user.id", ondelete="SET NULL"), nullable=True)


class Exercise(ReviewableMixin, TimestampMixin, db.Model):
    """A written exercise (type BAC or application) with its full correction."""
    KINDS = ("bac", "application", "graphique", "document", "schema")
    id = db.Column(db.Integer, primary_key=True)
    slug = db.Column(db.String(80), nullable=True, unique=True)
    chapter_id = db.Column(db.Integer, db.ForeignKey("chapter.id"), nullable=False, index=True)
    lesson_id = db.Column(db.Integer, db.ForeignKey("lesson.id"), nullable=True)
    title = db.Column(db.String(255), nullable=False)
    kind = db.Column(db.String(20), nullable=False, default="bac")
    difficulty = db.Column(db.Integer, nullable=False, default=2)  # 1..3
    duration_min = db.Column(db.Integer, nullable=False, default=20)
    statement = db.Column(db.Text, nullable=False, default="")    # Markdown
    correction = db.Column(db.Text, nullable=False, default="")   # Markdown
    position = db.Column(db.Integer, nullable=False, default=0)
    # v13: multi-question exercises, hints, points, language
    hints = db.Column(db.Text, nullable=False, default="")             # one hint per line
    points = db.Column(db.Float, nullable=False, default=0)
    parts_json = db.Column(db.Text, nullable=False, default="[]")      # [{text, points, answer, hint, kind}]
    language = db.Column(db.String(10), nullable=False, default="fr")
    publish_at = db.Column(db.DateTime(timezone=True), nullable=True)
    chapter = db.relationship("Chapter")

    @property
    def parts(self) -> list[dict]:
        try:
            raw = json.loads(self.parts_json or "[]")
        except ValueError:
            return []
        return raw if isinstance(raw, list) else []

    def to_dict(self, with_correction=True):
        data = {"id": self.id, "chapter_id": self.chapter_id, "lesson_id": self.lesson_id,
                "chapter": self.chapter.title if self.chapter else None, "title": self.title,
                "kind": self.kind, "difficulty": self.difficulty, "duration_min": self.duration_min,
                "statement": self.statement, "origin": self.origin, "verified": self.verified,
                "published": self.published, "created_by_id": self.created_by_id,
                "position": self.position, "hints": lines(self.hints or ""), "points": self.points or 0,
                "language": self.language or "fr",
                "publish_at": self.publish_at.isoformat() if self.publish_at else None,
                "parts": [{k: v for k, v in p.items() if with_correction or k != "answer"} for p in self.parts]}
        if with_correction:
            data["correction"] = self.correction
        return data


class Question(ReviewableMixin, TimestampMixin, db.Model):
    """A QCM (one or more right choices) or vrai/faux item, auto-corrected server-side."""
    KINDS = ("qcm", "vf")
    id = db.Column(db.Integer, primary_key=True)
    slug = db.Column(db.String(80), nullable=True, unique=True)
    chapter_id = db.Column(db.Integer, db.ForeignKey("chapter.id"), nullable=False, index=True)
    lesson_id = db.Column(db.Integer, db.ForeignKey("lesson.id"), nullable=True)
    kind = db.Column(db.String(10), nullable=False, default="qcm")
    prompt = db.Column(db.Text, nullable=False)
    choices_json = db.Column(db.Text, nullable=False, default="[]")
    answer_json = db.Column(db.Text, nullable=False, default="[]")   # sorted list of correct indices
    explanation = db.Column(db.Text, nullable=False, default="")
    difficulty = db.Column(db.Integer, nullable=False, default=2)
    chapter = db.relationship("Chapter")

    @property
    def choices(self) -> list[str]:
        return json.loads(self.choices_json or "[]")

    @property
    def answer(self) -> list[int]:
        return sorted(json.loads(self.answer_json or "[]"))

    def to_dict(self, reveal=False):
        data = {"id": self.id, "chapter_id": self.chapter_id, "lesson_id": self.lesson_id,
                "chapter": self.chapter.title if self.chapter else None, "kind": self.kind,
                "prompt": self.prompt, "choices": self.choices, "multiple": len(self.answer) > 1,
                "difficulty": self.difficulty, "origin": self.origin, "verified": self.verified,
                "published": self.published, "created_by_id": self.created_by_id}
        if reveal:
            data.update(answer=self.answer, explanation=self.explanation)
        return data


class QuizAttempt(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    chapter_id = db.Column(db.Integer, db.ForeignKey("chapter.id"), nullable=True)
    mode = db.Column(db.String(20), nullable=False, default="practice")  # practice | exam | review
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False, index=True)
    duration_s = db.Column(db.Integer, nullable=False, default=0)
    score = db.Column(db.Integer, nullable=False, default=0)
    total = db.Column(db.Integer, nullable=False, default=0)
    details_json = db.Column(db.Text, nullable=False, default="[]")  # [{question_id, chosen, correct}]
    chapter = db.relationship("Chapter")

    @property
    def details(self):
        return json.loads(self.details_json or "[]")

    def to_dict(self):
        return {"id": self.id, "chapter_id": self.chapter_id,
                "chapter": self.chapter.title if self.chapter else None, "mode": self.mode,
                "created_at": self.created_at.isoformat(), "duration_s": self.duration_s,
                "score": self.score, "total": self.total,
                "percent": round(100 * self.score / self.total) if self.total else 0}


class LessonProgress(db.Model):
    __table_args__ = (db.UniqueConstraint("user_id", "lesson_id"),)
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    lesson_id = db.Column(db.Integer, db.ForeignKey("lesson.id", ondelete="CASCADE"), nullable=False)
    completed_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)


class FlashcardState(db.Model):
    """Leitner box (1..5) of one dictionary term for one student."""
    __table_args__ = (db.UniqueConstraint("user_id", "term_id"),)
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    term_id = db.Column(db.Integer, db.ForeignKey("term.id", ondelete="CASCADE"), nullable=False)
    box = db.Column(db.Integer, nullable=False, default=1)
    due_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)
    reviews = db.Column(db.Integer, nullable=False, default=0)
    lapses = db.Column(db.Integer, nullable=False, default=0)


class StudyEvent(db.Model):
    """One line per learning action: feeds the streak, the activity chart and badges."""
    KINDS = ("lesson", "quiz", "flashcard", "exercise")
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    kind = db.Column(db.String(20), nullable=False)
    ref_id = db.Column(db.Integer, nullable=True)
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False, index=True)


# ---------------------------------------------------------------- master upgrade, phase 4
class BacExam(OwnedMixin, TimestampMixin, db.Model):
    """An entry of the national-exam archive. `official` may only be set by an admin, and only
    with a source URL on an official domain (see config BAC_OFFICIAL_DOMAINS): nothing is ever
    shown as an official exam without a public, checkable source."""
    SESSIONS = ("normale", "rattrapage")
    id = db.Column(db.Integer, primary_key=True)
    year = db.Column(db.Integer, nullable=False, index=True)
    session = db.Column(db.String(20), nullable=False, default="normale")
    title = db.Column(db.String(255), nullable=False)
    source_url = db.Column(db.String(500), nullable=False, default="")
    official = db.Column(db.Boolean, nullable=False, default=False)
    verified_by_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="SET NULL"), nullable=True)
    subject_document_id = db.Column(db.Integer, db.ForeignKey("document.id", ondelete="SET NULL"), nullable=True)
    correction_document_id = db.Column(db.Integer, db.ForeignKey("document.id", ondelete="SET NULL"), nullable=True)
    chapters = db.Column(db.String(500), nullable=False, default="")    # comma-separated chapter ids
    notes = db.Column(db.Text, nullable=False, default="")
    published = db.Column(db.Boolean, nullable=False, default=False)
    subject_slug = db.Column(db.String(20), nullable=False, default="svt")   # v11
    branch = db.Column(db.String(20), nullable=False, default="")           # v11: "" = not specified
    # v12 exam library: national / regional / mock ("blanc") / practice, the region for regional papers,
    # the official duration and the parts (exercises) used for navigation in the exam room.
    EXAM_TYPES = ("national", "regional", "blanc", "entrainement")
    exam_type = db.Column(db.String(20), nullable=False, default="national")
    region = db.Column(db.String(80), nullable=False, default="")
    duration_min = db.Column(db.Integer, nullable=False, default=0)        # 0 = not given
    parts_json = db.Column(db.Text, nullable=False, default="[]")          # [{"title": "Exercice 1", "points": 5}]
    subject_document = db.relationship("Document", foreign_keys=[subject_document_id])
    correction_document = db.relationship("Document", foreign_keys=[correction_document_id])
    verified_by = db.relationship("User", foreign_keys=[verified_by_id])

    def chapter_ids(self) -> list[int]:
        return [int(x) for x in self.chapters.split(",") if x.strip().isdigit()]

    def to_dict(self):
        def doc(d):
            return {"id": d.id, "title": d.title, "page_count": d.page_count} if d and d.published and d.status == "ready" else None
        return {"id": self.id, "year": self.year, "session": self.session, "title": self.title,
                "source_url": self.source_url, "official": self.official,
                "verified_by": verifier_name(self.verified_by) if self.official else None,
                "subject": doc(self.subject_document), "correction": doc(self.correction_document),
                "subject_document_id": self.subject_document_id, "correction_document_id": self.correction_document_id,
                "chapter_ids": self.chapter_ids(), "notes": self.notes, "published": self.published,
                "created_by_id": self.created_by_id, "subject_slug": self.subject_slug, "branch": self.branch,
                "exam_type": self.exam_type, "region": self.region, "duration_min": self.duration_min,
                "parts": self.parts(), "paper_id": self.paper_id()}

    def paper_id(self):
        """v13: id of the published Ilmova-designed paper shown in the exam room instead of a PDF."""
        row = db.session.query(ExamPaper.id).filter_by(bac_exam_id=self.id, status="published").first()
        return row[0] if row else None

    def parts(self) -> list[dict]:
        import json
        try:
            rows = json.loads(self.parts_json or "[]")
        except ValueError:
            return []
        return [{"title": str(r.get("title", ""))[:120], "points": r.get("points")} for r in rows if isinstance(r, dict)][:20]


class ExamAttempt(db.Model):
    """v12: a student sitting a BAC paper in the exam room: timer, answers per part, then the
    correction is shown and the student scores themselves (or a teacher does). Private to its owner
    and to staff who can see the student's work."""
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    exam_id = db.Column(db.Integer, db.ForeignKey("bac_exam.id", ondelete="CASCADE"), nullable=False, index=True)
    status = db.Column(db.String(20), nullable=False, default="in_progress")    # in_progress | submitted
    started_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)
    submitted_at = db.Column(db.DateTime(timezone=True), nullable=True)
    duration_s = db.Column(db.Integer, nullable=False, default=0)
    answers_json = db.Column(db.Text, nullable=False, default="{}")
    score = db.Column(db.Float, nullable=True)
    max_score = db.Column(db.Float, nullable=True)
    exam = db.relationship("BacExam")

    def answers(self) -> dict:
        import json
        try:
            d = json.loads(self.answers_json or "{}")
            return d if isinstance(d, dict) else {}
        except ValueError:
            return {}

    def to_dict(self, with_answers=True):
        iso = lambda d: d.isoformat() if d else None   # noqa: E731
        out = {"id": self.id, "exam_id": self.exam_id, "status": self.status, "started_at": iso(self.started_at),
               "submitted_at": iso(self.submitted_at), "duration_s": self.duration_s, "score": self.score,
               "max_score": self.max_score,
               "percent": round(100 * self.score / self.max_score) if self.score is not None and self.max_score else None,
               "exam": {"id": self.exam.id, "title": self.exam.title, "year": self.exam.year, "session": self.exam.session,
                        "subject_slug": self.exam.subject_slug} if self.exam else None}
        if with_answers:
            out["answers"] = self.answers()
        return out


class Note(TimestampMixin, db.Model):
    """A student's private notebook page. Only its owner can ever read it (no admin view)."""
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    title = db.Column(db.String(255), nullable=False, default="")
    body = db.Column(db.Text, nullable=False, default="")
    chapter_id = db.Column(db.Integer, db.ForeignKey("chapter.id", ondelete="SET NULL"), nullable=True)
    pinned = db.Column(db.Boolean, nullable=False, default=False)
    chapter = db.relationship("Chapter")

    def to_dict(self):
        return {"id": self.id, "title": self.title, "body": self.body, "chapter_id": self.chapter_id,
                "chapter": self.chapter.title if self.chapter else None, "pinned": self.pinned,
                "created_at": self.created_at.isoformat() if self.created_at else None,
                "updated_at": self.updated_at.isoformat() if self.updated_at else None}


class StudyPlan(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"), nullable=False, unique=True)
    bac_date = db.Column(db.Date, nullable=True)
    days_per_week = db.Column(db.Integer, nullable=False, default=5)


class PlanItem(db.Model):
    """One revision task on the student's calendar."""
    KINDS = ("cours", "qcm", "exercice", "fiche", "flashcards", "autre")
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    day = db.Column(db.Date, nullable=False, index=True)
    kind = db.Column(db.String(20), nullable=False, default="cours")
    chapter_id = db.Column(db.Integer, db.ForeignKey("chapter.id", ondelete="SET NULL"), nullable=True)
    title = db.Column(db.String(255), nullable=False, default="")
    done = db.Column(db.Boolean, nullable=False, default=False)
    auto = db.Column(db.Boolean, nullable=False, default=False)
    chapter = db.relationship("Chapter")

    def to_dict(self):
        return {"id": self.id, "day": self.day.isoformat(), "kind": self.kind, "chapter_id": self.chapter_id,
                "chapter": self.chapter.title if self.chapter else None, "title": self.title,
                "done": self.done, "auto": self.auto}


# ---------------------------------------------------------------- master upgrade, phase 5
class DocFavorite(db.Model):
    __table_args__ = (db.UniqueConstraint("user_id", "document_id"),)
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    document_id = db.Column(db.Integer, db.ForeignKey("document.id", ondelete="CASCADE"), nullable=False)
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)


class PersonalFile(db.Model):
    """A file a student keeps in their own space (PDF, DOCX, image). Private: only the owner
    can list, open or delete it; it is never indexed for other students or the assistant."""
    KINDS = ("pdf", "docx", "image")
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    filename = db.Column(db.String(255), nullable=False)
    stored_filename = db.Column(db.String(80), nullable=False, unique=True)
    kind = db.Column(db.String(10), nullable=False)
    mimetype = db.Column(db.String(60), nullable=False)
    size = db.Column(db.Integer, nullable=False, default=0)
    pages = db.Column(db.Integer, nullable=False, default=0)
    text = db.Column(db.Text, nullable=False, default="")
    method = db.Column(db.String(20), nullable=False, default="")   # pdf_text | docx_text | ocr | none
    chapter_id = db.Column(db.Integer, db.ForeignKey("chapter.id", ondelete="SET NULL"), nullable=True)
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)
    chapter = db.relationship("Chapter")

    def to_dict(self):
        return {"id": self.id, "filename": self.filename, "kind": self.kind, "size": self.size, "pages": self.pages,
                "method": self.method, "text_chars": len(self.text), "chapter_id": self.chapter_id,
                "chapter": self.chapter.title if self.chapter else None, "created_at": self.created_at.isoformat()}


# --------------------------------------------------------------------------- messaging (v6.1)
class Room(db.Model):
    """A conversation between people: `direct` (exactly two members) or `group`.
    Only members can read it; nothing here is ever shown to the AI assistant."""
    __tablename__ = "msg_room"
    KINDS = ("direct", "group")
    id = db.Column(db.Integer, primary_key=True)
    kind = db.Column(db.String(10), nullable=False, default="direct")
    title = db.Column(db.String(80), nullable=False, default="")
    direct_key = db.Column(db.String(40), nullable=True, unique=True)    # "small_id:big_id" for direct rooms
    created_by_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="SET NULL"), nullable=True)
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)
    last_message_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False, index=True)
    subject_slug = db.Column(db.String(20), nullable=True, index=True)   # v11: open discussion space of a subject
    members = db.relationship("RoomMember", backref="room", cascade="all, delete-orphan")


class RoomMember(db.Model):
    __tablename__ = "msg_member"
    __table_args__ = (db.UniqueConstraint("room_id", "user_id"),)
    id = db.Column(db.Integer, primary_key=True)
    room_id = db.Column(db.Integer, db.ForeignKey("msg_room.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    is_admin = db.Column(db.Boolean, nullable=False, default=False)        # group admin (creator by default)
    last_read_id = db.Column(db.Integer, nullable=False, default=0)
    joined_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)
    # v8: personal settings for this conversation (each member has their own)
    pinned_at = db.Column(db.DateTime(timezone=True), nullable=True)
    archived_at = db.Column(db.DateTime(timezone=True), nullable=True)
    muted_until = db.Column(db.DateTime(timezone=True), nullable=True)
    notify = db.Column(db.String(10), nullable=False, default="all")      # all | none
    wallpaper = db.Column(db.String(20), nullable=False, default="default")
    bubble_color = db.Column(db.String(7), nullable=False, default="")
    sound = db.Column(db.String(20), nullable=False, default="default")
    wallpaper_dim = db.Column(db.Integer, nullable=False, default=0)       # v9.1: 0-80 % darkening, for readability
    user = db.relationship("User")


class RoomMessage(db.Model):
    """A text message and/or one attachment (image, audio, PDF, Word). Deleting is soft: the row
    stays (so replies and order hold) but the text is cleared and the file is removed from disk."""
    __tablename__ = "msg_message"
    id = db.Column(db.Integer, primary_key=True)
    room_id = db.Column(db.Integer, db.ForeignKey("msg_room.id", ondelete="CASCADE"), nullable=False, index=True)
    sender_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="SET NULL"), nullable=True, index=True)
    body = db.Column(db.Text, nullable=False, default="")
    kind = db.Column(db.String(10), nullable=False, default="text")         # text | image | audio | file
    file_name = db.Column(db.String(255), nullable=True)
    stored_filename = db.Column(db.String(80), nullable=True, unique=True)
    mimetype = db.Column(db.String(60), nullable=True)
    size = db.Column(db.Integer, nullable=False, default=0)
    duration = db.Column(db.Float, nullable=True)                           # seconds, voice notes
    reply_to_id = db.Column(db.Integer, db.ForeignKey("msg_message.id", ondelete="SET NULL"), nullable=True)
    forwarded = db.Column(db.Boolean, nullable=False, default=False)
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)
    edited_at = db.Column(db.DateTime(timezone=True), nullable=True)
    deleted_at = db.Column(db.DateTime(timezone=True), nullable=True)
    deleted_by_id = db.Column(db.Integer, nullable=True)
    sender = db.relationship("User")
    room = db.relationship("Room")

    def to_dict(self):
        deleted = self.deleted_at is not None
        reply = db.session.get(RoomMessage, self.reply_to_id) if self.reply_to_id else None
        return {
            "id": self.id, "room_id": self.room_id, "sender_id": self.sender_id,
            "sender": self.sender.full_name or self.sender.username if self.sender else "Compte supprimé",
            "sender_role": self.sender.role if self.sender else None,
            "body": "" if deleted else self.body, "kind": "deleted" if deleted else self.kind,
            "file_name": None if deleted else self.file_name, "size": 0 if deleted else self.size,
            "duration": self.duration, "mimetype": None if deleted else self.mimetype,
            "file_url": None if deleted or not self.stored_filename else f"/api/messages/{self.id}/file",
            "reply_to": None if not reply else {
                "id": reply.id, "sender": (reply.sender.full_name or reply.sender.username) if reply.sender else "",
                "body": "Message supprimé" if reply.deleted_at else (reply.body[:120] or reply.file_name or reply.kind)},
            "created_at": self.created_at.isoformat(),
            "edited_at": self.edited_at.isoformat() if self.edited_at and not deleted else None,
            "deleted": deleted, "forwarded": bool(self.forwarded) and not deleted,
            "reactions": [] if deleted else MessageReaction.summary(self.id),
        }


class RoomEvent(db.Model):
    """Append-only change feed for the live stream: new / edit / delete messages, room changes.
    Clients resume with the last event id they saw, so nothing is missed after a reconnect."""
    __tablename__ = "msg_event"
    id = db.Column(db.Integer, primary_key=True)
    room_id = db.Column(db.Integer, db.ForeignKey("msg_room.id", ondelete="CASCADE"), nullable=False, index=True)
    kind = db.Column(db.String(12), nullable=False)          # message | edit | delete | room | read
    message_id = db.Column(db.Integer, nullable=True)
    user_id = db.Column(db.Integer, nullable=True)           # for room events: who joined/left; read: reader
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)


class MessageReaction(db.Model):
    """One emoji reaction per person and message (v6.4). Choosing the same emoji again removes it."""
    __tablename__ = "msg_reaction"
    __table_args__ = (db.UniqueConstraint("message_id", "user_id"),)
    id = db.Column(db.Integer, primary_key=True)
    message_id = db.Column(db.Integer, db.ForeignKey("msg_message.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"), nullable=False)
    emoji = db.Column(db.String(16), nullable=False)
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)

    @staticmethod
    def summary(message_id: int) -> list[dict]:
        groups: dict[str, list[int]] = {}
        for r in MessageReaction.query.filter_by(message_id=message_id).order_by(MessageReaction.id):
            groups.setdefault(r.emoji, []).append(r.user_id)
        return [{"emoji": e, "user_ids": ids} for e, ids in groups.items()]


# --------------------------------------------------------------------------- classes (v6.2)
class Classroom(db.Model):
    """A teacher's class. Students join with its code; it has its own group chat (msg_room),
    announcements, shared resources and assignments."""
    __tablename__ = "classroom"
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(80), nullable=False)
    school = db.Column(db.String(160), nullable=False, default="")
    level = db.Column(db.String(60), nullable=False, default="2BAC SVT")
    code = db.Column(db.String(12), nullable=False, unique=True, index=True)
    teacher_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="SET NULL"), nullable=True, index=True)
    room_id = db.Column(db.Integer, db.ForeignKey("msg_room.id", ondelete="SET NULL"), nullable=True)
    join_open = db.Column(db.Boolean, nullable=False, default=True)
    archived = db.Column(db.Boolean, nullable=False, default=False)
    join_approval = db.Column(db.Boolean, nullable=False, default=False)   # v10.1: teacher approves each join
    subject_slug = db.Column(db.String(20), nullable=False, default="svt")   # v11
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)
    teacher = db.relationship("User")
    members = db.relationship("ClassMember", backref="classroom", cascade="all, delete-orphan")


class ClassMember(db.Model):
    __tablename__ = "class_member"
    __table_args__ = (db.UniqueConstraint("class_id", "user_id"),)
    id = db.Column(db.Integer, primary_key=True)
    class_id = db.Column(db.Integer, db.ForeignKey("classroom.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    role = db.Column(db.String(10), nullable=False, default="student")      # student | teacher
    group_name = db.Column(db.String(40), nullable=False, default="")     # v10.1: groups inside a class
    joined_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)
    user = db.relationship("User")


class ClassPost(db.Model):
    """An announcement or a shared resource (PDF, Word, image, link) posted to one class."""
    __tablename__ = "class_post"
    KINDS = ("announcement", "resource")
    id = db.Column(db.Integer, primary_key=True)
    class_id = db.Column(db.Integer, db.ForeignKey("classroom.id", ondelete="CASCADE"), nullable=False, index=True)
    author_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="SET NULL"), nullable=True)
    kind = db.Column(db.String(14), nullable=False, default="announcement")
    title = db.Column(db.String(160), nullable=False, default="")
    body = db.Column(db.Text, nullable=False, default="")
    link = db.Column(db.String(500), nullable=False, default="")
    chapter_id = db.Column(db.Integer, db.ForeignKey("chapter.id", ondelete="SET NULL"), nullable=True)
    file_name = db.Column(db.String(255), nullable=True)
    stored_filename = db.Column(db.String(80), nullable=True, unique=True)
    mimetype = db.Column(db.String(80), nullable=True)
    size = db.Column(db.Integer, nullable=False, default=0)
    pinned = db.Column(db.Boolean, nullable=False, default=False)
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)
    author = db.relationship("User")
    chapter = db.relationship("Chapter")


class Assignment(db.Model):
    """Homework for a class: a QCM, a timed mock exam (barème /20), an exercise to do, or a free
    task with a file to hand in. QCM/exam questions are drawn ONCE at creation, so every student
    gets the same paper."""
    __tablename__ = "assignment"
    KINDS = ("qcm", "exam", "exercise", "task")
    id = db.Column(db.Integer, primary_key=True)
    class_id = db.Column(db.Integer, db.ForeignKey("classroom.id", ondelete="CASCADE"), nullable=False, index=True)
    teacher_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="SET NULL"), nullable=True)
    kind = db.Column(db.String(10), nullable=False, default="qcm")
    title = db.Column(db.String(160), nullable=False)
    instructions = db.Column(db.Text, nullable=False, default="")
    chapter_id = db.Column(db.Integer, db.ForeignKey("chapter.id", ondelete="SET NULL"), nullable=True)
    exercise_id = db.Column(db.Integer, db.ForeignKey("exercise.id", ondelete="SET NULL"), nullable=True)
    question_ids_json = db.Column(db.Text, nullable=False, default="[]")
    time_limit_min = db.Column(db.Integer, nullable=True)
    due_at = db.Column(db.DateTime(timezone=True), nullable=True)
    closed = db.Column(db.Boolean, nullable=False, default=False)
    rubric_json = db.Column(db.Text, nullable=False, default="[]")      # v10.1: [{label, points}]
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)
    chapter = db.relationship("Chapter")
    exercise = db.relationship("Exercise")

    @property
    def rubric(self) -> list:
        try:
            return json.loads(self.rubric_json or "[]")
        except ValueError:
            return []

    @property
    def question_ids(self):
        return json.loads(self.question_ids_json or "[]")


class Submission(db.Model):
    __tablename__ = "assignment_submission"
    __table_args__ = (db.UniqueConstraint("assignment_id", "student_id"),)
    id = db.Column(db.Integer, primary_key=True)
    assignment_id = db.Column(db.Integer, db.ForeignKey("assignment.id", ondelete="CASCADE"), nullable=False, index=True)
    student_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    status = db.Column(db.String(10), nullable=False, default="started")     # started | submitted
    started_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)
    submitted_at = db.Column(db.DateTime(timezone=True), nullable=True)
    late = db.Column(db.Boolean, nullable=False, default=False)
    score = db.Column(db.Integer, nullable=True)
    total = db.Column(db.Integer, nullable=True)
    details_json = db.Column(db.Text, nullable=False, default="[]")
    text = db.Column(db.Text, nullable=False, default="")
    file_name = db.Column(db.String(255), nullable=True)
    stored_filename = db.Column(db.String(80), nullable=True, unique=True)
    mimetype = db.Column(db.String(80), nullable=True)
    size = db.Column(db.Integer, nullable=False, default=0)
    grade = db.Column(db.Float, nullable=True)                  # /20, set by the teacher (or computed)
    feedback = db.Column(db.Text, nullable=False, default="")
    rubric_json = db.Column(db.Text, nullable=False, default="{}")      # v10.1: {criterion index: points}
    graded_at = db.Column(db.DateTime(timezone=True), nullable=True)
    student = db.relationship("User")
    assignment = db.relationship("Assignment", backref=db.backref("submissions", cascade="all, delete-orphan"))


# --------------------------------------------------------------------------- group calls (v6.2)
class ClassJoinRequest(db.Model):
    """v10.1: a student asked to join a class that needs the teacher's approval (NOT a member yet)."""
    __tablename__ = "class_join_request"
    __table_args__ = (db.UniqueConstraint("class_id", "user_id"),)
    id = db.Column(db.Integer, primary_key=True)
    class_id = db.Column(db.Integer, db.ForeignKey("classroom.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)
    user = db.relationship("User")


class CallSession(db.Model):
    """A live audio/video call attached to a conversation (direct, group or class chat).
    Media flows peer-to-peer (WebRTC); the server only relays the connection set-up."""
    __tablename__ = "call_session"
    id = db.Column(db.Integer, primary_key=True)
    room_id = db.Column(db.Integer, db.ForeignKey("msg_room.id", ondelete="CASCADE"), nullable=False, index=True)
    started_by_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="SET NULL"), nullable=True)
    started_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)
    ended_at = db.Column(db.DateTime(timezone=True), nullable=True)
    kind = db.Column(db.String(10), nullable=False, default="video")          # audio | video (v8)
    answered_at = db.Column(db.DateTime(timezone=True), nullable=True)        # first other person joined
    started_by = db.relationship("User")
    room = db.relationship("Room")


class CallInvite(db.Model):
    """Who was rung for a call and what happened: ringing, accepted, declined, missed (v8).
    Feeds the incoming-call screen, missed-call notifications and the call history."""
    __tablename__ = "call_invite"
    __table_args__ = (db.UniqueConstraint("call_id", "user_id"),)
    STATUSES = ("ringing", "accepted", "declined", "missed")
    id = db.Column(db.Integer, primary_key=True)
    call_id = db.Column(db.Integer, db.ForeignKey("call_session.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    status = db.Column(db.String(10), nullable=False, default="ringing", index=True)
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)
    responded_at = db.Column(db.DateTime(timezone=True), nullable=True)
    call = db.relationship("CallSession")


class CallParticipant(db.Model):
    __tablename__ = "call_participant"
    id = db.Column(db.Integer, primary_key=True)
    call_id = db.Column(db.Integer, db.ForeignKey("call_session.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    joined_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)
    last_seen = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)
    left_at = db.Column(db.DateTime(timezone=True), nullable=True)
    user = db.relationship("User")


class CallSignal(db.Model):
    """WebRTC set-up messages (offer / answer / ICE candidate) relayed between two participants.
    Short-lived: rows older than an hour are purged."""
    __tablename__ = "call_signal"
    id = db.Column(db.Integer, primary_key=True)
    call_id = db.Column(db.Integer, db.ForeignKey("call_session.id", ondelete="CASCADE"), nullable=False, index=True)
    from_id = db.Column(db.Integer, nullable=False)
    to_id = db.Column(db.Integer, nullable=False, index=True)
    kind = db.Column(db.String(12), nullable=False)
    payload = db.Column(db.Text, nullable=False, default="")
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)


# --------------------------------------------------------------------------- live class quiz (v6.3)
class LiveQuiz(db.Model):
    """A quiz the teacher runs live in class: everybody answers the same question at the same time,
    faster correct answers earn more points, a leaderboard is shown after each question."""
    __tablename__ = "live_quiz"
    STATES = ("lobby", "question", "reveal", "finished")
    id = db.Column(db.Integer, primary_key=True)
    class_id = db.Column(db.Integer, db.ForeignKey("classroom.id", ondelete="CASCADE"), nullable=False, index=True)
    teacher_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="SET NULL"), nullable=True)
    title = db.Column(db.String(160), nullable=False, default="Quiz en direct")
    question_ids_json = db.Column(db.Text, nullable=False, default="[]")
    seconds = db.Column(db.Integer, nullable=False, default=20)
    state = db.Column(db.String(10), nullable=False, default="lobby")
    index = db.Column(db.Integer, nullable=False, default=-1)
    question_started_at = db.Column(db.DateTime(timezone=True), nullable=True)
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)
    finished_at = db.Column(db.DateTime(timezone=True), nullable=True)

    @property
    def question_ids(self):
        return json.loads(self.question_ids_json or "[]")


class LiveAnswer(db.Model):
    __tablename__ = "live_answer"
    __table_args__ = (db.UniqueConstraint("quiz_id", "question_id", "student_id"),)
    id = db.Column(db.Integer, primary_key=True)
    quiz_id = db.Column(db.Integer, db.ForeignKey("live_quiz.id", ondelete="CASCADE"), nullable=False, index=True)
    question_id = db.Column(db.Integer, nullable=False)
    student_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    chosen_json = db.Column(db.Text, nullable=False, default="[]")
    correct = db.Column(db.Boolean, nullable=False, default=False)
    points = db.Column(db.Integer, nullable=False, default=0)
    answered_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)


# --------------------------------------------------------------------------- v7: workspaces
class SciItem(TimestampMixin, db.Model):
    """A student's own work saved from the Atelier scientifique or the Laboratoire: a drawing,
    a graph, a data table, a lab-notebook entry, PDF annotations, a digitized curve, a geological
    cross-section, or a saved experimental result. Private: only the owner reads it.
    `data` is the tool's JSON document (validated for size, not for shape)."""
    __tablename__ = "sci_item"
    KINDS = ("drawing", "graph", "table", "notebook", "annotation", "digitizer", "section", "result", "bookmark",
             "vocab", "question", "selfcheck",   # v10: personal vocabulary, questions for the teacher, self-assessment
             "comment")                          # v10.1: teacher's reusable feedback comments
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    kind = db.Column(db.String(20), nullable=False, index=True)
    title = db.Column(db.String(200), nullable=False, default="")
    data_json = db.Column(db.Text, nullable=False, default="{}")
    chapter_id = db.Column(db.Integer, db.ForeignKey("chapter.id", ondelete="SET NULL"), nullable=True)
    chapter = db.relationship("Chapter")

    def to_dict(self, with_data=True):
        out = {"id": self.id, "kind": self.kind, "title": self.title, "chapter_id": self.chapter_id,
               "chapter": self.chapter.title if self.chapter else None,
               "created_at": self.created_at.isoformat() if self.created_at else None,
               "updated_at": self.updated_at.isoformat() if self.updated_at else None}
        if with_data:
            out["data"] = json.loads(self.data_json or "{}")
        return out


# --------------------------------------------------------------------------- v8 security
class UserSession(db.Model):
    """One row per signed-in device. The cookie only carries a random id; the database keeps
    its SHA-256. Deleting/revoking the row logs that device out at its next request."""
    __tablename__ = "user_session"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    sid_hash = db.Column(db.String(64), nullable=False, unique=True)
    device_hash = db.Column(db.String(64), nullable=False, default="", index=True)
    ua_family = db.Column(db.String(80), nullable=False, default="")    # "Chrome · Android": no version, no full UA
    ip_hint = db.Column(db.String(40), nullable=False, default="")      # truncated, e.g. 41.92.12.x
    remember = db.Column(db.Boolean, nullable=False, default=False)
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)
    last_seen_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)
    expires_at = db.Column(db.DateTime(timezone=True), nullable=False)
    revoked_at = db.Column(db.DateTime(timezone=True), nullable=True)
    revoke_reason = db.Column(db.String(40), nullable=False, default="")

    user = db.relationship("User")


class SecurityEvent(db.Model):
    """Security signals for the admin dashboard. Privacy: no passwords, no message content,
    no full IP (a truncated hint plus a salted hash to group repeated attempts)."""
    __tablename__ = "security_event"
    SEVERITIES = ("info", "warning", "critical")
    id = db.Column(db.Integer, primary_key=True)
    kind = db.Column(db.String(40), nullable=False, index=True)
    severity = db.Column(db.String(10), nullable=False, default="info", index=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="SET NULL"), nullable=True, index=True)
    ip_hash = db.Column(db.String(16), nullable=False, default="", index=True)
    ip_hint = db.Column(db.String(40), nullable=False, default="")
    method = db.Column(db.String(8), nullable=False, default="")
    path = db.Column(db.String(200), nullable=False, default="")
    details = db.Column(db.String(500), nullable=False, default="")
    resolved = db.Column(db.Boolean, nullable=False, default=False)
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False, index=True)

    user = db.relationship("User")

    def to_dict(self):
        return {"id": self.id, "kind": self.kind, "severity": self.severity, "user_id": self.user_id,
                "user": (self.user.username if self.user else None), "ip_hash": self.ip_hash,
                "ip_hint": self.ip_hint, "method": self.method, "path": self.path, "details": self.details,
                "resolved": self.resolved, "created_at": self.created_at.isoformat()}


class RateBucket(db.Model):
    """Fixed-window counters shared by every worker process (login, 2FA, reset...)."""
    __tablename__ = "rate_bucket"
    key = db.Column(db.String(120), primary_key=True)
    window_start = db.Column(db.Float, nullable=False)
    count = db.Column(db.Integer, nullable=False, default=0)


class Notification(db.Model):
    """In-app notification (bell). services/notify.py creates them and adds Web Push delivery.
    group_key collapses repeated events (e.g. several messages of one conversation) into one row."""
    __tablename__ = "notification"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    kind = db.Column(db.String(30), nullable=False, index=True)
    group_key = db.Column(db.String(60), nullable=False, default="", index=True)
    count = db.Column(db.Integer, nullable=False, default=1)
    title = db.Column(db.String(160), nullable=False)
    body = db.Column(db.String(500), nullable=False, default="")
    link = db.Column(db.String(300), nullable=False, default="")
    data_json = db.Column(db.Text, nullable=False, default="{}")
    read_at = db.Column(db.DateTime(timezone=True), nullable=True)
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False, index=True)

    def to_dict(self):
        return {"id": self.id, "kind": self.kind, "title": self.title, "body": self.body, "link": self.link,
                "data": json.loads(self.data_json or "{}"), "read": self.read_at is not None,
                "count": self.count or 1, "created_at": self.created_at.isoformat()}


class PushSubscription(db.Model):
    """One browser that accepted Web Push for a user. Tied to the session that created it, so
    logging out (or revoking that device) stops the pushes on that browser. The endpoint is
    checked against known push services (no request to arbitrary servers: SSRF)."""
    __tablename__ = "push_subscription"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    session_id = db.Column(db.Integer, db.ForeignKey("user_session.id", ondelete="CASCADE"), nullable=True, index=True)
    endpoint = db.Column(db.String(800), nullable=False, unique=True)
    p256dh = db.Column(db.String(200), nullable=False)
    auth = db.Column(db.String(60), nullable=False)
    ua_family = db.Column(db.String(80), nullable=False, default="")
    failures = db.Column(db.Integer, nullable=False, default=0)
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)
    last_ok_at = db.Column(db.DateTime(timezone=True), nullable=True)


class ScheduledNotification(db.Model):
    """A notification written by a teacher or an admin, sent now or at send_at by the scheduler."""
    __tablename__ = "scheduled_notification"
    id = db.Column(db.Integer, primary_key=True)
    author_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    audience = db.Column(db.String(40), nullable=False)          # all | students | staff | class:<id> | user:<id>
    audience_label = db.Column(db.String(160), nullable=False, default="")
    kind = db.Column(db.String(20), nullable=False, default="system")
    title = db.Column(db.String(160), nullable=False)
    body = db.Column(db.String(500), nullable=False, default="")
    link = db.Column(db.String(300), nullable=False, default="")
    send_at = db.Column(db.DateTime(timezone=True), nullable=False, index=True)
    sent_at = db.Column(db.DateTime(timezone=True), nullable=True, index=True)
    cancelled_at = db.Column(db.DateTime(timezone=True), nullable=True)
    recipients = db.Column(db.Integer, nullable=False, default=0)
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)
    author = db.relationship("User")

    def to_dict(self):
        status = "cancelled" if self.cancelled_at else "sent" if self.sent_at else "scheduled"
        return {"id": self.id, "audience": self.audience, "audience_label": self.audience_label, "kind": self.kind,
                "title": self.title, "body": self.body, "link": self.link, "status": status,
                "send_at": self.send_at.isoformat(), "sent_at": self.sent_at.isoformat() if self.sent_at else None,
                "recipients": self.recipients, "author": (self.author.full_name or self.author.username) if self.author else ""}


class ReminderLog(db.Model):
    """One row per automatic reminder already sent (unique key): never twice, even with several
    server processes running the scheduler at the same time."""
    __tablename__ = "reminder_log"
    id = db.Column(db.Integer, primary_key=True)
    key = db.Column(db.String(120), nullable=False, unique=True)
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False, index=True)


# --------------------------------------------------------------------------- SVT Smart Board (v8)
class Board(db.Model):
    """A shared whiteboard. Access: its owner, the members of the conversation it belongs to
    (room_id) or the members of a class (class_id). Hosts (owner, class teachers) control it."""
    __tablename__ = "board"
    id = db.Column(db.Integer, primary_key=True)
    owner_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    title = db.Column(db.String(120), nullable=False, default="Tableau")
    room_id = db.Column(db.Integer, db.ForeignKey("msg_room.id", ondelete="SET NULL"), nullable=True, index=True)
    class_id = db.Column(db.Integer, db.ForeignKey("classroom.id", ondelete="SET NULL"), nullable=True, index=True)
    settings_json = db.Column(db.Text, nullable=False, default="{}")
    archived = db.Column(db.Boolean, nullable=False, default=False)
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False, index=True)
    owner = db.relationship("User")
    pages = db.relationship("BoardPage", backref="board", cascade="all, delete-orphan", order_by="BoardPage.position")


class BoardPage(db.Model):
    __tablename__ = "board_page"
    BACKGROUNDS = ("blank", "grid", "lines", "dots", "dark")
    id = db.Column(db.Integer, primary_key=True)
    board_id = db.Column(db.Integer, db.ForeignKey("board.id", ondelete="CASCADE"), nullable=False, index=True)
    position = db.Column(db.Integer, nullable=False, default=0)
    background = db.Column(db.String(10), nullable=False, default="blank")
    bg_file = db.Column(db.String(80), nullable=True)               # imported PDF page / image (PNG/JPEG)
    bg_label = db.Column(db.String(160), nullable=False, default="")


class BoardOp(db.Model):
    """One drawing operation (stroke, shape, text, image, erase, clear, undo). The page is the
    replay of its operations: nothing is lost, everyone converges, and undo is just another op."""
    __tablename__ = "board_op"
    id = db.Column(db.Integer, primary_key=True)
    board_id = db.Column(db.Integer, db.ForeignKey("board.id", ondelete="CASCADE"), nullable=False, index=True)
    page_id = db.Column(db.Integer, db.ForeignKey("board_page.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="SET NULL"), nullable=True)
    kind = db.Column(db.String(10), nullable=False)
    data_json = db.Column(db.Text, nullable=False, default="{}")
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)


# --------------------------------------------------------------------------- live classroom (v8)
class LiveSession(db.Model):
    """A class taught live: scheduled or started now by a teacher of the class. It runs on the
    class conversation's call (WebRTC), with a waiting room, attendance, raised hands, a session
    chat and the class whiteboard. `version` increases on every change (live updates)."""
    __tablename__ = "live_session"
    STATUSES = ("scheduled", "live", "ended", "cancelled")
    id = db.Column(db.Integer, primary_key=True)
    class_id = db.Column(db.Integer, db.ForeignKey("classroom.id", ondelete="CASCADE"), nullable=False, index=True)
    teacher_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="SET NULL"), nullable=True)
    title = db.Column(db.String(120), nullable=False, default="Classe en direct")
    description = db.Column(db.String(1000), nullable=False, default="")
    status = db.Column(db.String(10), nullable=False, default="scheduled", index=True)
    scheduled_at = db.Column(db.DateTime(timezone=True), nullable=True, index=True)
    duration_min = db.Column(db.Integer, nullable=False, default=60)
    started_at = db.Column(db.DateTime(timezone=True), nullable=True)
    ended_at = db.Column(db.DateTime(timezone=True), nullable=True)
    call_id = db.Column(db.Integer, db.ForeignKey("call_session.id", ondelete="SET NULL"), nullable=True)
    board_id = db.Column(db.Integer, db.ForeignKey("board.id", ondelete="SET NULL"), nullable=True)
    settings_json = db.Column(db.Text, nullable=False, default="{}")
    version = db.Column(db.Integer, nullable=False, default=1)
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)
    classroom = db.relationship("Classroom")
    teacher = db.relationship("User")


class LiveAttendee(db.Model):
    """One student's place in a live session: waiting → admitted (or refused / removed), hand
    raised, first and last time seen. Minutes come from the call presence."""
    __tablename__ = "live_attendee"
    __table_args__ = (db.UniqueConstraint("session_id", "user_id"),)
    STATUSES = ("waiting", "admitted", "refused", "removed")
    id = db.Column(db.Integer, primary_key=True)
    session_id = db.Column(db.Integer, db.ForeignKey("live_session.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    status = db.Column(db.String(10), nullable=False, default="waiting")
    requested_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)
    admitted_at = db.Column(db.DateTime(timezone=True), nullable=True)
    hand_at = db.Column(db.DateTime(timezone=True), nullable=True)
    hands = db.Column(db.Integer, nullable=False, default=0)
    user = db.relationship("User")


class LiveMessage(db.Model):
    """Session chat: a message or a question for the teacher (who can mark it answered)."""
    __tablename__ = "live_message"
    id = db.Column(db.Integer, primary_key=True)
    session_id = db.Column(db.Integer, db.ForeignKey("live_session.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="SET NULL"), nullable=True)
    body = db.Column(db.String(1000), nullable=False)
    question = db.Column(db.Boolean, nullable=False, default=False)
    answered = db.Column(db.Boolean, nullable=False, default=False)
    deleted = db.Column(db.Boolean, nullable=False, default=False)
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)
    user = db.relationship("User")


# --------------------------------------------------------------------------- lesson videos (v8)
class VideoSource(db.Model):
    """Where videos come from (a channel, an institution, a teacher). Managed by admins; every
    video names its source, its licence and the link to the original."""
    __tablename__ = "video_source"
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(120), nullable=False, unique=True)
    kind = db.Column(db.String(12), nullable=False, default="youtube")      # youtube | vimeo | teacher | institution
    website = db.Column(db.String(300), nullable=False, default="")
    default_license = db.Column(db.String(20), nullable=False, default="youtube")
    trusted = db.Column(db.Boolean, nullable=False, default=True)
    notes = db.Column(db.String(500), nullable=False, default="")
    created_by_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="SET NULL"), nullable=True)
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)


class Video(db.Model):
    """A lesson video: a YouTube or Vimeo video played with the official player, or a file the
    teacher uploaded (and owns or may distribute). Teachers' videos wait for an admin's review."""
    __tablename__ = "video"
    PROVIDERS = ("youtube", "vimeo", "file")
    STATUSES = ("draft", "pending", "published", "rejected")
    id = db.Column(db.Integer, primary_key=True)
    title = db.Column(db.String(200), nullable=False)
    description = db.Column(db.Text, nullable=False, default="")
    lesson_id = db.Column(db.Integer, db.ForeignKey("lesson.id", ondelete="SET NULL"), nullable=True, index=True)
    chapter_id = db.Column(db.Integer, db.ForeignKey("chapter.id", ondelete="SET NULL"), nullable=True, index=True)
    provider = db.Column(db.String(10), nullable=False, default="youtube")
    external_id = db.Column(db.String(40), nullable=False, default="")
    file_name = db.Column(db.String(80), nullable=True)
    file_sd_name = db.Column(db.String(80), nullable=True)               # optional lighter version
    file_size = db.Column(db.Integer, nullable=False, default=0)
    mime = db.Column(db.String(30), nullable=False, default="")
    thumb_name = db.Column(db.String(80), nullable=True)
    subtitles_json = db.Column(db.Text, nullable=False, default="[]")    # [{lang, label, file}]
    author = db.Column(db.String(160), nullable=False, default="")       # teacher or channel shown to students
    source_id = db.Column(db.Integer, db.ForeignKey("video_source.id", ondelete="SET NULL"), nullable=True)
    source_url = db.Column(db.String(500), nullable=False, default="")
    license = db.Column(db.String(20), nullable=False, default="youtube")
    allow_download = db.Column(db.Boolean, nullable=False, default=False)
    duration_s = db.Column(db.Integer, nullable=True)
    language = db.Column(db.String(10), nullable=False, default="fr")
    level = db.Column(db.String(40), nullable=False, default="2BAC SVT")
    subject_slug = db.Column(db.String(20), nullable=False, default="svt", index=True)   # v11
    branches = db.Column(db.String(120), nullable=False, default="")                   # v11: "" = all
    difficulty = db.Column(db.Integer, nullable=False, default=2)                      # v11: 1 easy .. 3 hard
    status = db.Column(db.String(10), nullable=False, default="draft", index=True)
    review_note = db.Column(db.String(500), nullable=False, default="")
    reviewed_by_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="SET NULL"), nullable=True)
    position = db.Column(db.Integer, nullable=False, default=0)
    created_by_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="SET NULL"), nullable=True, index=True)
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)
    published_at = db.Column(db.DateTime(timezone=True), nullable=True, index=True)
    chapters_json = db.Column(db.Text, nullable=False, default="[]")   # v13: [{t: seconds, title}]
    view_count = db.Column(db.Integer, nullable=False, default=0)      # v13
    lesson = db.relationship("Lesson")
    chapter = db.relationship("Chapter")
    source = db.relationship("VideoSource")
    created_by = db.relationship("User", foreign_keys=[created_by_id])


class VideoProgress(db.Model):
    """Resume point and real watching time of one user on one video. watched_s only grows with
    time actually spent playing (checked against the clock on the server), so seeking to the end
    or refreshing the page does not "complete" a video."""
    __tablename__ = "video_progress"
    __table_args__ = (db.UniqueConstraint("user_id", "video_id"),)
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    video_id = db.Column(db.Integer, db.ForeignKey("video.id", ondelete="CASCADE"), nullable=False, index=True)
    position_s = db.Column(db.Float, nullable=False, default=0)
    watched_s = db.Column(db.Float, nullable=False, default=0)
    completed = db.Column(db.Boolean, nullable=False, default=False)
    completed_at = db.Column(db.DateTime(timezone=True), nullable=True)
    last_beat_at = db.Column(db.DateTime(timezone=True), nullable=True)
    updated_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False, index=True)
    video = db.relationship("Video")


# --------------------------------------------------------------------------- SVT Points (v8)
class PointsLedger(db.Model):
    """Every point earned or spent, with WHY (kind) and a unique key per achievement, so the same
    lesson, video or question can never pay twice. Balance = sum of amounts."""
    __tablename__ = "points_ledger"
    __table_args__ = (db.UniqueConstraint("user_id", "key"),)
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    amount = db.Column(db.Integer, nullable=False)
    kind = db.Column(db.String(20), nullable=False, index=True)
    key = db.Column(db.String(120), nullable=False)
    ref = db.Column(db.String(200), nullable=False, default="")
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False, index=True)


class PointsMark(db.Model):
    """Server-side facts the rules need (when a lesson was opened, a question first answered)."""
    __tablename__ = "points_mark"
    __table_args__ = (db.UniqueConstraint("user_id", "key"),)
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    key = db.Column(db.String(120), nullable=False)
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)


class UserBadge(db.Model):
    __tablename__ = "user_badge"
    __table_args__ = (db.UniqueConstraint("user_id", "badge"),)
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    badge = db.Column(db.String(40), nullable=False)
    earned_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)


class UserReward(db.Model):
    """A premium profile item bought with points (theme, frame, background, emblem)."""
    __tablename__ = "user_reward"
    __table_args__ = (db.UniqueConstraint("user_id", "item_kind", "item_id"),)
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    item_kind = db.Column(db.String(12), nullable=False)
    item_id = db.Column(db.String(30), nullable=False)
    cost = db.Column(db.Integer, nullable=False, default=0)
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)


class GeneratedImage(db.Model):
    """v9.1 AI image creator: one picture made from a prompt (file re-encoded as JPEG, owner-only)."""
    __tablename__ = "ai_image"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    prompt = db.Column(db.String(500), nullable=False)
    style = db.Column(db.String(20), nullable=False, default="schema")
    provider = db.Column(db.String(20), nullable=False)
    file = db.Column(db.String(80), nullable=False)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc))


# --------------------------------------------------------------------------- v10.2: admin tools
class LessonRevision(db.Model):
    """Snapshot of a lesson BEFORE an edit or a restore, so any earlier text can be brought back."""
    __tablename__ = "lesson_revision"
    FIELDS = ("title", "title_ar", "chapter_id", "summary", "content", "key_points", "common_mistakes",
              "explanation_ar", "explanation_darija", "source_note")
    id = db.Column(db.Integer, primary_key=True)
    lesson_id = db.Column(db.Integer, db.ForeignKey("lesson.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="SET NULL"), nullable=True)
    reason = db.Column(db.String(40), nullable=False, default="edit")      # edit | restore
    data_json = db.Column(db.Text, nullable=False, default="{}")
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)
    user = db.relationship("User")


class SupportTicket(db.Model):
    __tablename__ = "support_ticket"
    CATEGORIES = ("compte", "cours", "technique", "suggestion", "autre")
    STATUSES = ("open", "answered", "closed")
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    subject = db.Column(db.String(160), nullable=False)
    category = db.Column(db.String(20), nullable=False, default="autre")
    status = db.Column(db.String(12), nullable=False, default="open", index=True)
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)
    user = db.relationship("User")
    messages = db.relationship("SupportMessage", cascade="all, delete-orphan", order_by="SupportMessage.id",
                               back_populates="ticket")


class SupportMessage(db.Model):
    __tablename__ = "support_message"
    id = db.Column(db.Integer, primary_key=True)
    ticket_id = db.Column(db.Integer, db.ForeignKey("support_ticket.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="SET NULL"), nullable=True)
    staff = db.Column(db.Boolean, nullable=False, default=False)
    body = db.Column(db.Text, nullable=False)
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)
    ticket = db.relationship("SupportTicket", back_populates="messages")
    user = db.relationship("User")


# --------------------------------------------------------------------------- v10.3: certificates
class Certificate(db.Model):
    """Attestation de progression (NOT an official diploma). Issued only when the server-computed
    mastery of a chapter reaches the threshold; verifiable by anyone with its random code."""
    __tablename__ = "certificate"
    id = db.Column(db.Integer, primary_key=True)
    code = db.Column(db.String(16), nullable=False, unique=True, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    chapter_id = db.Column(db.Integer, db.ForeignKey("chapter.id", ondelete="SET NULL"), nullable=True)
    title = db.Column(db.String(255), nullable=False)
    mastery = db.Column(db.Integer, nullable=False, default=0)
    answered = db.Column(db.Integer, nullable=False, default=0)
    revoked = db.Column(db.Boolean, nullable=False, default=False)
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)
    user = db.relationship("User")
    __table_args__ = (db.UniqueConstraint("user_id", "chapter_id", name="uq_certificate_user_chapter"),)


# --------------------------------------------------------------------------- v11 Ilmova: subjects, branches, API tokens
class Subject(db.Model):
    """A BAC subject (SVT, Mathématiques, Physique-Chimie, Anglais, Philosophie). Units, chapters,
    videos, classes and discussion spaces belong to one subject."""
    __tablename__ = "subject"
    id = db.Column(db.Integer, primary_key=True)
    slug = db.Column(db.String(20), nullable=False, unique=True)
    name = db.Column(db.String(80), nullable=False)
    name_ar = db.Column(db.String(80), nullable=False, default="")
    short = db.Column(db.String(12), nullable=False, default="")
    color = db.Column(db.String(7), nullable=False, default="#4F46E5")
    icon = db.Column(db.String(20), nullable=False, default="book")
    tagline = db.Column(db.String(200), nullable=False, default="")
    position = db.Column(db.Integer, nullable=False, default=0)
    active = db.Column(db.Boolean, nullable=False, default=True)
    description = db.Column(db.Text, nullable=False, default="")        # v13
    levels = db.Column(db.String(120), nullable=False, default="2BAC")  # v13: comma-separated

    def to_dict(self):
        return {"id": self.id, "slug": self.slug, "name": self.name, "name_ar": self.name_ar, "short": self.short,
                "color": self.color, "icon": self.icon, "tagline": self.tagline, "position": self.position,
                "active": self.active, "description": self.description or "", "levels": split_csv(self.levels or "")}


class BacBranch(db.Model):
    """A Moroccan 2BAC stream ("filière / option"), e.g. Sciences Physiques. `subjects` lists the
    subject slugs taught in it (editable by admins: the list is a starting point, not an official text)."""
    __tablename__ = "bac_branch"
    id = db.Column(db.Integer, primary_key=True)
    slug = db.Column(db.String(20), nullable=False, unique=True)
    name = db.Column(db.String(120), nullable=False)
    name_ar = db.Column(db.String(120), nullable=False, default="")
    track = db.Column(db.String(40), nullable=False, default="")    # "Sciences", "Lettres", "Économie"
    subjects = db.Column(db.String(200), nullable=False, default="")
    position = db.Column(db.Integer, nullable=False, default=0)
    active = db.Column(db.Boolean, nullable=False, default=True)

    def to_dict(self):
        return {"id": self.id, "slug": self.slug, "name": self.name, "name_ar": self.name_ar, "track": self.track,
                "subjects": split_csv(self.subjects), "position": self.position, "active": self.active}


class ApiToken(db.Model):
    """Bearer tokens for the mobile apps. Only the SHA-256 of the token is stored. A token dies
    with its user's session_version (password change, block, « log out everywhere »)."""
    __tablename__ = "api_token"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    token_hash = db.Column(db.String(64), nullable=False, unique=True)
    device_name = db.Column(db.String(80), nullable=False, default="")
    session_version = db.Column(db.Integer, nullable=False, default=1)
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)
    last_used_at = db.Column(db.DateTime(timezone=True), nullable=True)
    expires_at = db.Column(db.DateTime(timezone=True), nullable=False)
    revoked_at = db.Column(db.DateTime(timezone=True), nullable=True)

    def to_dict(self, current_id=None):
        return {"id": self.id, "device_name": self.device_name, "current": self.id == current_id,
                "created_at": self.created_at.isoformat() if self.created_at else None,
                "last_used_at": self.last_used_at.isoformat() if self.last_used_at else None,
                "expires_at": self.expires_at.isoformat() if self.expires_at else None}


# =========================================================================== v13
def _iso(dt):
    return dt.isoformat() if dt else None


def _loads(raw, default):
    try:
        value = json.loads(raw or "")
    except (TypeError, ValueError):
        return default
    return value if isinstance(value, type(default)) else default


class DocumentVersion(db.Model):
    """The previous file of a document that was replaced. Never deleted with the replacement:
    the original stays on disk and can be downloaded or restored."""
    id = db.Column(db.Integer, primary_key=True)
    document_id = db.Column(db.Integer, db.ForeignKey("document.id", ondelete="CASCADE"), nullable=False, index=True)
    stored_filename = db.Column(db.String(255), nullable=False)
    original_filename = db.Column(db.String(255), nullable=False, default="")
    page_count = db.Column(db.Integer, nullable=False, default=0)
    file_size = db.Column(db.Integer, nullable=False, default=0)
    note = db.Column(db.String(255), nullable=False, default="")
    created_by_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="SET NULL"), nullable=True)
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)

    def to_dict(self):
        return {"id": self.id, "document_id": self.document_id, "original_filename": self.original_filename,
                "page_count": self.page_count, "file_size": self.file_size, "note": self.note,
                "created_at": _iso(self.created_at)}


class ContentEvent(db.Model):
    """One view / download / attempt of a content item. The only source of the analytics
    "most viewed / most downloaded" lists (no estimates). user_id NULL = visitor."""
    TYPES = ("lesson", "document", "video", "exercise", "exam", "exam_paper", "philo")
    ACTIONS = ("view", "download", "attempt")
    id = db.Column(db.Integer, primary_key=True)
    content_type = db.Column(db.String(20), nullable=False)
    content_id = db.Column(db.Integer, nullable=False)
    action = db.Column(db.String(12), nullable=False, default="view")
    user_id = db.Column(db.Integer, nullable=True, index=True)
    subject_slug = db.Column(db.String(20), nullable=False, default="")
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False, index=True)
    __table_args__ = (db.Index("ix_content_event_target", "content_type", "content_id", "action"),)


class ReadingState(db.Model):
    """Where a user stopped in a PDF, and their bookmarks (private)."""
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"), nullable=False)
    document_id = db.Column(db.Integer, db.ForeignKey("document.id", ondelete="CASCADE"), nullable=False)
    last_page = db.Column(db.Integer, nullable=False, default=1)
    page_count = db.Column(db.Integer, nullable=False, default=0)
    bookmarks_json = db.Column(db.Text, nullable=False, default="[]")   # [{page, label}]
    updated_at = db.Column(db.DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)
    __table_args__ = (db.UniqueConstraint("user_id", "document_id", name="uq_reading_state"),)

    def to_dict(self):
        return {"document_id": self.document_id, "last_page": self.last_page, "page_count": self.page_count,
                "bookmarks": _loads(self.bookmarks_json, []), "updated_at": _iso(self.updated_at),
                "progress": round(100 * self.last_page / self.page_count) if self.page_count else 0}


class SavedItem(db.Model):
    """Personal library: a lesson, PDF, video, exercise or exam saved by a user."""
    TYPES = ("lesson", "document", "video", "exercise", "exam", "exam_paper", "philosopher")
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    item_type = db.Column(db.String(20), nullable=False)
    item_id = db.Column(db.Integer, nullable=False)
    note = db.Column(db.String(255), nullable=False, default="")
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)
    __table_args__ = (db.UniqueConstraint("user_id", "item_type", "item_id", name="uq_saved_item"),)


class ContentReport(db.Model):
    """A user's report (wrong answer, broken PDF...) or a teacher's publication request."""
    CATEGORIES = ("wrong_answer", "broken_pdf", "broken_video", "scientific_error", "translation_error",
                  "other", "publication_request")
    STATUSES = ("open", "in_progress", "resolved", "rejected")
    id = db.Column(db.Integer, primary_key=True)
    reporter_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="SET NULL"), nullable=True, index=True)
    target_type = db.Column(db.String(20), nullable=False)
    target_id = db.Column(db.Integer, nullable=True)
    target_label = db.Column(db.String(255), nullable=False, default="")
    category = db.Column(db.String(30), nullable=False, default="other")
    message = db.Column(db.Text, nullable=False, default="")
    status = db.Column(db.String(15), nullable=False, default="open", index=True)
    resolution = db.Column(db.Text, nullable=False, default="")
    handled_by_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="SET NULL"), nullable=True)
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False, index=True)
    updated_at = db.Column(db.DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)
    reporter = db.relationship("User", foreign_keys=[reporter_id])
    handled_by = db.relationship("User", foreign_keys=[handled_by_id])

    def to_dict(self, staff=False):
        data = {"id": self.id, "target_type": self.target_type, "target_id": self.target_id,
                "target_label": self.target_label, "category": self.category, "message": self.message,
                "status": self.status, "resolution": self.resolution,
                "created_at": _iso(self.created_at), "updated_at": _iso(self.updated_at)}
        if staff:
            data["reporter"] = verifier_name(self.reporter)
            data["handled_by"] = verifier_name(self.handled_by)
        return data


class ContentRevision(db.Model):
    """Generic version history (exam papers, philosophy templates, exercises, document metadata)."""
    id = db.Column(db.Integer, primary_key=True)
    content_type = db.Column(db.String(30), nullable=False)
    content_id = db.Column(db.Integer, nullable=False)
    data_json = db.Column(db.Text, nullable=False, default="{}")
    note = db.Column(db.String(255), nullable=False, default="")
    created_by_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="SET NULL"), nullable=True)
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)
    created_by = db.relationship("User")
    __table_args__ = (db.Index("ix_content_revision_target", "content_type", "content_id"),)

    def to_dict(self, full=False):
        data = {"id": self.id, "note": self.note, "created_at": _iso(self.created_at),
                "author": verifier_name(self.created_by)}
        if full:
            data["data"] = _loads(self.data_json, {})
        return data


class ExamPaper(db.Model):
    """An exam designed in the A4 exam designer. `data` holds header + parts → exercises →
    documents & questions (with answers and marking notes). Three outputs are rendered from it:
    the student paper, the detailed correction and the marking scheme."""
    STATUSES = ("draft", "review", "published", "archived")
    id = db.Column(db.Integer, primary_key=True)
    title = db.Column(db.String(255), nullable=False)
    subject_slug = db.Column(db.String(20), nullable=False, default="svt", index=True)
    branch = db.Column(db.String(20), nullable=False, default="")
    level = db.Column(db.String(40), nullable=False, default="2BAC")
    year = db.Column(db.Integer, nullable=True)
    session = db.Column(db.String(20), nullable=False, default="")        # normale | rattrapage | semestre 1...
    exam_type = db.Column(db.String(20), nullable=False, default="devoir")   # devoir | blanc | national | regional | entrainement
    language = db.Column(db.String(10), nullable=False, default="fr")
    duration_minutes = db.Column(db.Integer, nullable=False, default=120)
    status = db.Column(db.String(12), nullable=False, default="draft", index=True)
    origin = db.Column(db.String(12), nullable=False, default="staff")     # staff | ai
    data_json = db.Column(db.Text, nullable=False, default="{}")
    chapter_ids = db.Column(db.String(255), nullable=False, default="")
    bac_exam_id = db.Column(db.Integer, db.ForeignKey("bac_exam.id", ondelete="SET NULL"), nullable=True)
    created_by_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="SET NULL"), nullable=True, index=True)
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = db.Column(db.DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)
    published_at = db.Column(db.DateTime(timezone=True), nullable=True)
    created_by = db.relationship("User")

    @property
    def data(self) -> dict:
        return _loads(self.data_json, {})

    def total_points(self) -> float:
        total = 0.0
        for part in self.data.get("parts", []):
            for ex in part.get("exercises", []):
                for q in ex.get("questions", []):
                    try:
                        total += float(q.get("points") or 0)
                    except (TypeError, ValueError):
                        pass
        return round(total, 2)

    def to_dict(self, full=False, with_answers=True):
        out = {"id": self.id, "title": self.title, "subject": self.subject_slug, "branch": self.branch,
               "level": self.level, "year": self.year, "session": self.session, "exam_type": self.exam_type,
               "language": self.language, "duration_minutes": self.duration_minutes, "status": self.status,
               "origin": self.origin, "total_points": self.total_points(), "created_by_id": self.created_by_id,
               "author": verifier_name(self.created_by), "chapter_ids": [int(c) for c in split_csv(self.chapter_ids) if c.isdigit()],
               "bac_exam_id": self.bac_exam_id,
               "created_at": _iso(self.created_at), "updated_at": _iso(self.updated_at), "published_at": _iso(self.published_at)}
        if full:
            data = self.data
            if not with_answers:
                for part in data.get("parts", []):
                    for ex in part.get("exercises", []):
                        for q in ex.get("questions", []):
                            q.pop("answer", None)
                            q.pop("marking", None)
            out["data"] = data
        return out


class LessonGenJob(db.Model):
    """Multi-stage generation of a long lesson: outline first, then each section separately with
    the outline and a digest of the previous sections as context, then assembly into a lesson draft."""
    STATUSES = ("outline", "sections", "assembled", "failed")
    id = db.Column(db.Integer, primary_key=True)
    title = db.Column(db.String(255), nullable=False)
    subject_slug = db.Column(db.String(20), nullable=False, default="svt")
    chapter_id = db.Column(db.Integer, db.ForeignKey("chapter.id", ondelete="SET NULL"), nullable=True)
    language = db.Column(db.String(10), nullable=False, default="fr")
    level = db.Column(db.String(40), nullable=False, default="2BAC")
    instructions = db.Column(db.Text, nullable=False, default="")
    source_text = db.Column(db.Text, nullable=False, default="")         # optional reference course pasted/extracted
    outline_json = db.Column(db.Text, nullable=False, default="[]")      # [{key, title, goal}]
    sections_json = db.Column(db.Text, nullable=False, default="{}")     # {key: {content, status, model, words, updated_at}}
    status = db.Column(db.String(12), nullable=False, default="outline")
    lesson_id = db.Column(db.Integer, db.ForeignKey("lesson.id", ondelete="SET NULL"), nullable=True)
    issues_json = db.Column(db.Text, nullable=False, default="[]")
    created_by_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="SET NULL"), nullable=True, index=True)
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = db.Column(db.DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    def to_dict(self):
        return {"id": self.id, "title": self.title, "subject": self.subject_slug, "chapter_id": self.chapter_id,
                "language": self.language, "level": self.level, "instructions": self.instructions,
                "has_source": bool(self.source_text), "outline": _loads(self.outline_json, []),
                "sections": _loads(self.sections_json, {}), "status": self.status, "lesson_id": self.lesson_id,
                "issues": _loads(self.issues_json, []), "created_by_id": self.created_by_id,
                "created_at": _iso(self.created_at), "updated_at": _iso(self.updated_at)}


# --------------------------------------------------------------------------- philosophy (v13)
class PhiloMethod(db.Model):
    """A methodology template for one kind of BAC philosophy question, editable by admins."""
    QUESTION_TYPES = ("problematic", "text", "quote", "conceptual", "knowledge", "discussion", "synthesis")
    id = db.Column(db.Integer, primary_key=True)
    question_type = db.Column(db.String(20), nullable=False, unique=True)
    name_ar = db.Column(db.String(160), nullable=False)
    name_fr = db.Column(db.String(160), nullable=False, default="")
    description_ar = db.Column(db.Text, nullable=False, default="")
    steps_json = db.Column(db.Text, nullable=False, default="[]")        # [{title_ar, title_fr, guidance_ar, points?}]
    cues_json = db.Column(db.Text, nullable=False, default="[]")         # detection cues (extra words / phrases)
    ai_instructions = db.Column(db.Text, nullable=False, default="")
    enabled = db.Column(db.Boolean, nullable=False, default=True)
    reviewed = db.Column(db.Boolean, nullable=False, default=False)
    updated_at = db.Column(db.DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    def to_dict(self):
        return {"id": self.id, "question_type": self.question_type, "name_ar": self.name_ar, "name_fr": self.name_fr,
                "description_ar": self.description_ar, "steps": _loads(self.steps_json, []),
                "cues": _loads(self.cues_json, []), "ai_instructions": self.ai_instructions,
                "enabled": self.enabled, "reviewed": self.reviewed, "updated_at": _iso(self.updated_at)}


class Philosopher(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    slug = db.Column(db.String(60), nullable=False, unique=True)
    name_ar = db.Column(db.String(160), nullable=False)
    name_fr = db.Column(db.String(160), nullable=False)
    era = db.Column(db.String(80), nullable=False, default="")
    bio_ar = db.Column(db.Text, nullable=False, default="")
    bio_fr = db.Column(db.Text, nullable=False, default="")
    positions_json = db.Column(db.Text, nullable=False, default="[]")   # [{concept, theme_ar, position_ar, position_fr, arguments_ar}]
    concepts = db.Column(db.String(500), nullable=False, default="")    # main concepts (Arabic), comma-separated
    lesson_ids = db.Column(db.String(255), nullable=False, default="")
    exam_refs = db.Column(db.Text, nullable=False, default="")          # related exam questions (one per line)
    sources = db.Column(db.Text, nullable=False, default="")            # works/sources to check (one per line)
    reviewed = db.Column(db.Boolean, nullable=False, default=False)
    reviewed_by_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="SET NULL"), nullable=True)
    origin = db.Column(db.String(20), nullable=False, default="staff")
    published = db.Column(db.Boolean, nullable=False, default=True)
    updated_at = db.Column(db.DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)
    reviewed_by = db.relationship("User")

    def to_dict(self):
        return {"id": self.id, "slug": self.slug, "name_ar": self.name_ar, "name_fr": self.name_fr, "era": self.era,
                "bio_ar": self.bio_ar, "bio_fr": self.bio_fr, "positions": _loads(self.positions_json, []),
                "concepts": split_csv(self.concepts), "lesson_ids": [int(x) for x in split_csv(self.lesson_ids) if x.isdigit()],
                "exam_refs": lines(self.exam_refs), "sources": lines(self.sources), "reviewed": self.reviewed,
                "reviewed_by": verifier_name(self.reviewed_by), "origin": self.origin, "published": self.published,
                "updated_at": _iso(self.updated_at)}


class PhiloConcept(db.Model):
    """Bilingual philosophy dictionary entry (Arabic first)."""
    id = db.Column(db.Integer, primary_key=True)
    term_ar = db.Column(db.String(160), nullable=False)
    term_fr = db.Column(db.String(160), nullable=False, default="")
    module_ar = db.Column(db.String(120), nullable=False, default="")    # مجزوءة
    definition_ar = db.Column(db.Text, nullable=False, default="")
    definition_fr = db.Column(db.Text, nullable=False, default="")
    related = db.Column(db.String(300), nullable=False, default="")
    reviewed = db.Column(db.Boolean, nullable=False, default=False)
    origin = db.Column(db.String(20), nullable=False, default="staff")
    updated_at = db.Column(db.DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    def to_dict(self):
        return {"id": self.id, "term_ar": self.term_ar, "term_fr": self.term_fr, "module_ar": self.module_ar,
                "definition_ar": self.definition_ar, "definition_fr": self.definition_fr,
                "related": split_csv(self.related), "reviewed": self.reviewed, "origin": self.origin}


class PhiloRubric(db.Model):
    """A configurable marking grid. criteria: [{key, label_ar, label_fr, points, guidance_ar}]."""
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(160), nullable=False)
    question_types = db.Column(db.String(160), nullable=False, default="")   # "" = all
    criteria_json = db.Column(db.Text, nullable=False, default="[]")
    is_default = db.Column(db.Boolean, nullable=False, default=False)
    reviewed = db.Column(db.Boolean, nullable=False, default=False)
    note = db.Column(db.Text, nullable=False, default="")
    updated_at = db.Column(db.DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    @property
    def criteria(self) -> list[dict]:
        return _loads(self.criteria_json, [])

    def to_dict(self):
        crit = self.criteria
        return {"id": self.id, "name": self.name, "question_types": split_csv(self.question_types), "criteria": crit,
                "total": round(sum(float(c.get("points") or 0) for c in crit), 2), "is_default": self.is_default,
                "reviewed": self.reviewed, "note": self.note, "updated_at": _iso(self.updated_at)}


class PhiloText(db.Model):
    """A philosophical text or quotation entered by a teacher, with its verified source."""
    id = db.Column(db.Integer, primary_key=True)
    kind = db.Column(db.String(10), nullable=False, default="text")      # text | quote
    content = db.Column(db.Text, nullable=False)
    author_id = db.Column(db.Integer, db.ForeignKey("philosopher.id", ondelete="SET NULL"), nullable=True)
    source = db.Column(db.String(500), nullable=False, default="")       # book, page, exam year
    concept = db.Column(db.String(120), nullable=False, default="")
    thesis_ar = db.Column(db.Text, nullable=False, default="")           # teacher's expected thesis (for practice)
    question_ar = db.Column(db.Text, nullable=False, default="")
    published = db.Column(db.Boolean, nullable=False, default=False)
    created_by_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="SET NULL"), nullable=True)
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)
    author = db.relationship("Philosopher")

    def to_dict(self, with_answer=True):
        out = {"id": self.id, "kind": self.kind, "content": self.content, "author_id": self.author_id,
               "author": self.author.name_ar if self.author else None, "source": self.source,
               "concept": self.concept, "question_ar": self.question_ar, "published": self.published,
               "created_at": _iso(self.created_at)}
        if with_answer:
            out["thesis_ar"] = self.thesis_ar
        return out


class PhiloAttempt(db.Model):
    """A student's work sent to the philosophy tutor (correction or practice) and the feedback."""
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="CASCADE"), nullable=False, index=True)
    mode = db.Column(db.String(20), nullable=False, default="correct")
    question_type = db.Column(db.String(20), nullable=False, default="")
    prompt = db.Column(db.Text, nullable=False, default="")
    answer = db.Column(db.Text, nullable=False, default="")
    feedback_json = db.Column(db.Text, nullable=False, default="{}")
    score = db.Column(db.Float, nullable=True)
    total = db.Column(db.Float, nullable=True)
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)

    def to_dict(self):
        return {"id": self.id, "mode": self.mode, "question_type": self.question_type, "prompt": self.prompt,
                "answer": self.answer, "feedback": _loads(self.feedback_json, {}), "score": self.score,
                "total": self.total, "created_at": _iso(self.created_at)}


class VideoPlaylist(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    title = db.Column(db.String(200), nullable=False)
    description = db.Column(db.Text, nullable=False, default="")
    subject_slug = db.Column(db.String(20), nullable=False, default="svt")
    video_ids = db.Column(db.Text, nullable=False, default="")          # ordered, comma-separated
    published = db.Column(db.Boolean, nullable=False, default=False)
    created_by_id = db.Column(db.Integer, db.ForeignKey("user.id", ondelete="SET NULL"), nullable=True)
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)

    def ids(self) -> list[int]:
        return [int(x) for x in split_csv(self.video_ids) if x.isdigit()]

    def to_dict(self):
        return {"id": self.id, "title": self.title, "description": self.description, "subject": self.subject_slug,
                "video_ids": self.ids(), "published": self.published, "created_by_id": self.created_by_id,
                "created_at": _iso(self.created_at)}
