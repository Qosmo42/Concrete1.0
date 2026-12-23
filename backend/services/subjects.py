"""v11 (Ilmova): the five BAC subjects, the Moroccan 2BAC branches, and helpers to scope content.

The branch → subjects table below is a STARTING POINT that administrators can edit
(PATCH /api/admin/branches/<slug>). It lists which of the five platform subjects are taught in each
2BAC stream; it says nothing about coefficients or timetables (we do not invent official figures).
"""
from __future__ import annotations

from sqlalchemy import or_

from ..extensions import db
from ..models import BacBranch, Chapter, Subject, Unit, User, split_csv

SUBJECTS = [
    # slug, name, name_ar, short, color, icon, tagline
    ("svt", "Sciences de la Vie et de la Terre", "علوم الحياة والأرض", "SVT", "#16A34A", "leaf",
     "Biologie, géologie, génétique, immunologie."),
    ("math", "Mathématiques", "الرياضيات", "Maths", "#2563EB", "sigma",
     "Analyse, suites, complexes, probabilités, géométrie."),
    ("pc", "Physique-Chimie", "الفيزياء والكيمياء", "PC", "#EA580C", "atom",
     "Ondes, nucléaire, électricité, mécanique, chimie."),
    ("anglais", "Anglais", "الإنجليزية", "English", "#DB2777", "globe",
     "Reading, grammar, vocabulary, writing for the BAC."),
    ("philo", "Philosophie", "الفلسفة", "Philo", "#7C3AED", "bulb",
     "Notions, problématiques, dissertation, analyse de texte."),
]
BUILTIN_SLUGS = [s[0] for s in SUBJECTS]


class _SubjectSlugs:
    """v13: subjects are database-driven (admins create new ones). Behaves like the old list:
    `slug in SUBJECT_SLUGS`, iteration. Falls back to the built-in five outside a request/DB."""
    def _all(self) -> list[str]:
        try:
            rows = [s for (s,) in db.session.query(Subject.slug).order_by(Subject.position)]
        except Exception:      # no app context / table not created yet
            rows = []
        return rows or list(BUILTIN_SLUGS)

    def __contains__(self, item) -> bool:
        return item in self._all()

    def __iter__(self):
        return iter(self._all())

    def __len__(self) -> int:
        return len(self._all())

    def __getitem__(self, i):
        return self._all()[i]


SUBJECT_SLUGS = _SubjectSlugs()

SCI = "svt,math,pc,anglais,philo"
BRANCHES = [
    # slug, name, name_ar, track, subjects
    ("sm-a", "Sciences Mathématiques A", "العلوم الرياضية أ", "Sciences", SCI),
    ("sm-b", "Sciences Mathématiques B", "العلوم الرياضية ب", "Sciences", "math,pc,anglais,philo"),
    ("pc", "Sciences Physiques", "العلوم الفيزيائية", "Sciences", SCI),
    ("svt", "Sciences de la Vie et de la Terre", "علوم الحياة والأرض", "Sciences", SCI),
    ("sa", "Sciences Agronomiques", "العلوم الزراعية", "Sciences", SCI),
    ("eco", "Sciences Économiques", "العلوم الاقتصادية", "Économie", "math,anglais,philo"),
    ("sgc", "Sciences de Gestion Comptable", "علوم التدبير المحاسباتي", "Économie", "math,anglais,philo"),
    ("lettres", "Lettres", "الآداب", "Lettres", "anglais,philo"),
    ("sh", "Sciences Humaines", "العلوم الإنسانية", "Lettres", "anglais,philo"),
]
BUILTIN_BRANCHES = [b[0] for b in BRANCHES]


class _BranchSlugs(list):
    """v13: branches are database-driven too (admins can add one)."""
    def _all(self) -> list[str]:
        try:
            rows = [s for (s,) in db.session.query(BacBranch.slug).order_by(BacBranch.position)]
        except Exception:
            rows = []
        return rows or list(BUILTIN_BRANCHES)

    def __contains__(self, item) -> bool:
        return item in self._all()

    def __iter__(self):
        return iter(self._all())

    def __len__(self) -> int:
        return len(self._all())

    def __getitem__(self, i):
        return self._all()[i]


BRANCH_SLUGS = _BranchSlugs()

# Old free-text "level" values → branch (best effort, used once by the v24 migration).
_LEVEL_HINTS = [("sm", "sm-a"), ("math", "sm-a"), ("pc", "pc"), ("physi", "pc"), ("svt", "svt"), ("agro", "sa"),
                ("eco", "eco"), ("gestion", "sgc"), ("lettre", "lettres"), ("humain", "sh")]
_SUBJECT_HINTS = [("svt", "svt"), ("bio", "svt"), ("géol", "svt"), ("geol", "svt"), ("math", "math"),
                  ("physi", "pc"), ("chimi", "pc"), ("pc", "pc"), ("anglais", "anglais"), ("english", "anglais"),
                  ("philo", "philo")]


def ensure_catalog() -> None:
    """Insert missing subjects and branches (never overwrites an admin's edits)."""
    have = {s.slug for s in Subject.query.all()}
    for pos, (slug, name, ar, short, color, icon, tagline) in enumerate(SUBJECTS, start=1):
        if slug not in have:
            db.session.add(Subject(slug=slug, name=name, name_ar=ar, short=short, color=color, icon=icon,
                                   tagline=tagline, position=pos))
    have = {b.slug for b in BacBranch.query.all()}
    for pos, (slug, name, ar, track, subjects) in enumerate(BRANCHES, start=1):
        if slug not in have:
            db.session.add(BacBranch(slug=slug, name=name, name_ar=ar, track=track, subjects=subjects, position=pos))
    db.session.flush()


def subject(slug: str | None) -> Subject | None:
    if not slug:
        return None
    slug = str(slug).strip().lower()[:20]
    row = Subject.query.filter_by(slug=slug).first()
    if row is None and slug in SUBJECT_SLUGS and Subject.query.count() == 0:
        ensure_catalog()          # empty database (tests, first start): create the catalogue on demand
        row = Subject.query.filter_by(slug=slug).first()
    return row


def branch(slug: str | None) -> BacBranch | None:
    if not slug:
        return None
    slug = str(slug).strip().lower()[:20]
    row = BacBranch.query.filter_by(slug=slug).first()
    if row is None and slug in BRANCH_SLUGS and BacBranch.query.count() == 0:
        ensure_catalog()
        row = BacBranch.query.filter_by(slug=slug).first()
    return row


def svt_id() -> int | None:
    s = subject("svt")
    return s.id if s else None


def backfill_svt() -> int:
    """Everything created before v11 is SVT content: give it the SVT subject (only where empty)."""
    sid = svt_id()
    if sid is None:
        return 0
    n = Unit.query.filter(Unit.subject_id.is_(None)).update({"subject_id": sid}, synchronize_session=False)
    # A chapter follows its unit; chapters without a unit (staff-made "other" chapters) were SVT.
    for c in Chapter.query.filter(Chapter.subject_id.is_(None)).all():
        c.subject_id = c.unit.subject_id if c.unit and c.unit.subject_id else sid
        n += 1
    return n


def guess_branch(level: str) -> str:
    low = (level or "").lower()
    for hint, slug in _LEVEL_HINTS:
        if hint in low:
            return slug
    return ""


def guess_subjects(text: str) -> str:
    low = (text or "").lower()
    found = []
    for hint, slug in _SUBJECT_HINTS:
        if hint in low and slug not in found:
            found.append(slug)
    return ",".join(found)


# --------------------------------------------------------------------------- scoping
def branch_ok(branches_csv: str, branch_slug: str | None) -> bool:
    """An item tagged with branches is shown only to those branches; untagged = every branch."""
    tags = split_csv(branches_csv)
    return not branch_slug or not tags or branch_slug in tags


def chapter_visible(ch: Chapter, branch_slug: str | None) -> bool:
    if ch.branches:
        return branch_ok(ch.branches, branch_slug)
    return branch_ok(ch.unit.branches if ch.unit else "", branch_slug)


def chapter_ids(subject_slug: str | None, branch_slug: str | None = None) -> list[int] | None:
    """Published chapter ids of a subject (and branch). None = no subject filter asked."""
    if not subject_slug:
        return None
    s = subject(subject_slug)
    if s is None:
        return []
    q = Chapter.query.filter_by(published=True)
    q = q.filter(or_(Chapter.subject_id == s.id, Chapter.subject_id.is_(None))) if s.slug == "svt" \
        else q.filter(Chapter.subject_id == s.id)
    return [c.id for c in q.all() if chapter_visible(c, branch_slug)]


def teacher_subjects(user: User | None) -> list[str]:
    return split_csv(user.subject_slugs) if user else []


def can_teach(user: User, subject_slug: str | None) -> bool:
    """Professors with declared subjects may only manage content of those subjects. Admins (and
    professors with no declared subject, as before v11) are not restricted."""
    from ..permissions import has_permission
    if has_permission(user, "content.manage_all"):
        return True
    mine = teacher_subjects(user)
    return not mine or not subject_slug or subject_slug in mine


def subject_of(obj) -> str | None:
    """The subject slug of a piece of content (chapter, lesson, question, exercise, video...)."""
    if obj is None:
        return None
    if getattr(obj, "subject_slug", None):
        return obj.subject_slug
    sid = getattr(obj, "subject_id", None)
    if sid:
        s = db.session.get(Subject, sid)
        return s.slug if s else None
    for rel in ("chapter", "unit", "lesson"):
        parent = getattr(obj, rel, None)
        if parent is not None and parent is not obj:
            return subject_of(parent)
    return None


def effective_branch(user: User | None, asked: str | None) -> str | None:
    """The branch to filter by: an explicit slug, "me" (the user's own branch), or the user's branch."""
    if asked and asked != "me":
        return asked if asked in BRANCH_SLUGS or branch(asked) else None
    return (user.branch or None) if user else None
