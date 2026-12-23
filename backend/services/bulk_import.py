"""Bulk import / export of course content as JSON (v9.2).

One file can add many chapters, lessons, QCM questions, exercises and dictionary terms at once.
The SAME planner runs for the preview and for the real import, so what the admin sees in the
preview is exactly what will be written. Nothing is written while the preview runs.

Accepted shapes (all keys optional except titles):

    {"format": "svt-ai", "version": 1,
     "chapters": [{"title": ..., "domain": "biologie", "lessons": [{...lesson, "questions": [...],
                   "exercises": [...], "terms": [...]}], "questions": [...], "exercises": [...]}],
     "lessons": [{"chapter": "Titre d'un chapitre existant", "title": ..., ...}],
     "questions": [{"chapter": ..., "prompt": ...}], "exercises": [...], "terms": [...]}

    [ {lesson}, {lesson}, ... ]            a bare list = lessons
    {"title": ..., "content": ...}         one lesson

Rules (same as the forms): staff content arrives as « non vérifié · non publié » unless the
importer ticks « vérifié et publié » (then their name is recorded as the verifier). Creating
chapters (programme structure) needs `content.manage_all`. Existing items are matched by title
(per chapter) and are skipped, updated or duplicated according to `on_duplicate`.
"""
from __future__ import annotations

import json
import re
from dataclasses import dataclass, field

from ..extensions import db
from ..models import Chapter, Exercise, Lesson, Question, Term, Unit
from ..permissions import can_edit_content, has_permission
from . import retrieval
from .text import fold

FORMAT = "svt-ai"
VERSION = 1
LIMITS = {"chapters": 100, "lessons": 500, "questions": 5000, "exercises": 1000, "terms": 3000}
ON_DUPLICATE = ("skip", "update", "create")
LESSON_TEXT = ("content", "summary", "source_note", "explanation_ar", "explanation_darija")
LETTERS = "ABCDEF"


class ImportError_(ValueError):
    """The whole payload is unusable (not JSON, wrong shape, too big)."""


@dataclass
class Item:
    type: str                 # chapter | lesson | question | exercise | term
    title: str
    action: str = "create"    # create | update | skip | error
    parent: str = ""
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    data: dict = field(default_factory=dict, repr=False)
    target: object = field(default=None, repr=False)        # existing row for update/skip
    chapter_ref: object = field(default=None, repr=False)   # Chapter row or Item(chapter, create)
    lesson_ref: object = field(default=None, repr=False)    # Lesson row or Item(lesson, create)
    path: str = ""

    def to_dict(self):
        return {"type": self.type, "title": self.title[:160], "action": self.action, "parent": self.parent,
                "errors": self.errors, "warnings": self.warnings, "path": self.path}


def _key(text) -> str:
    return re.sub(r"\s+", " ", fold(str(text or ""))).strip()


def _s(value, limit=None) -> str:
    text = "" if value is None else str(value)
    text = text.replace("\r\n", "\n").strip()
    return text[:limit] if limit else text


def _lines(value) -> str:
    if isinstance(value, list):
        return "\n".join(_s(v) for v in value if _s(v))
    return _s(value)


def _int(value, default, lo, hi):
    try:
        return min(max(int(value), lo), hi)
    except (TypeError, ValueError):
        return default


def parse_payload(raw) -> dict:
    """bytes/str/obj -> normalised dict with the 5 lists."""
    if isinstance(raw, (bytes, bytearray)):
        try:
            raw = raw.decode("utf-8-sig")
        except UnicodeDecodeError:
            raise ImportError_("Le fichier n’est pas en UTF-8. Enregistrez-le en UTF-8 puis réessayez.")
    if isinstance(raw, str):
        try:
            raw = json.loads(raw)
        except json.JSONDecodeError as exc:
            raise ImportError_(f"JSON invalide, ligne {exc.lineno}, colonne {exc.colno} : {exc.msg}.")
    if isinstance(raw, list):
        raw = {"lessons": raw}
    if not isinstance(raw, dict):
        raise ImportError_("Le JSON doit être un objet { … } ou une liste de leçons [ … ].")
    if "title" in raw and not any(k in raw for k in LIMITS):
        raw = {"lessons": [raw]}
    fmt = raw.get("format")
    if fmt not in (None, FORMAT):
        raise ImportError_(f"Format « {fmt} » inconnu : attendu « {FORMAT} ».")
    out = {}
    for name in LIMITS:
        value = raw.get(name, [])
        if not isinstance(value, list):
            raise ImportError_(f"« {name} » doit être une liste [ … ].")
        out[name] = value
    if not any(out.values()):
        raise ImportError_("Le fichier ne contient rien à importer (chapters, lessons, questions, exercises ou terms).")
    return out


class Planner:
    def __init__(self, user, on_duplicate="skip", publish=False):
        if on_duplicate not in ON_DUPLICATE:
            on_duplicate = "skip"
        self.user, self.on_duplicate, self.publish = user, on_duplicate, bool(publish)
        self.can_structure = has_permission(user, "content.manage_all")
        self.items: list[Item] = []
        self.chapters = {_key(c.title): c for c in Chapter.query.all()}
        self.chapters_by_id = {c.id: c for c in self.chapters.values()}
        self.chapters_by_slug = {c.slug: c for c in self.chapters.values() if c.slug}
        self.units = Unit.query.all()
        self.new_chapters: dict[str, Item] = {}
        self.new_lessons: dict[tuple, Item] = {}
        self.seen_questions: set = set()
        self.seen_exercises: set = set()
        self.seen_terms: set = set()
        self._terms = None
        self._lessons = None
        self.counts = {k: 0 for k in LIMITS}

    # ---- helpers ------------------------------------------------------------
    def _count(self, kind):
        self.counts[kind + "s"] += 1
        return self.counts[kind + "s"] <= LIMITS[kind + "s"]

    def _resolve_chapter(self, ref, item: Item):
        """ref: id (int), slug, title, or a chapter object {title, ...}. Returns row, Item or None."""
        if isinstance(ref, dict):
            ref = ref.get("id") or ref.get("slug") or ref.get("title")
        if ref in (None, ""):
            return None
        if isinstance(ref, int) or (isinstance(ref, str) and ref.isdigit()):
            row = self.chapters_by_id.get(int(ref))
            if not row:
                item.errors.append(f"Chapitre n°{ref} introuvable.")
            return row
        k = _key(ref)
        row = self.chapters_by_slug.get(str(ref)) or self.chapters.get(k) or self.new_chapters.get(k)
        if row is None:
            item.errors.append(f"Chapitre « {ref} » introuvable : créez-le dans « chapters » ou corrigez le titre.")
        return row

    @staticmethod
    def _chapter_title(ref) -> str:
        return ref.title if ref is not None else ""

    def _existing_lesson(self, title, chapter_ref):
        k = _key(title)
        cid = chapter_ref.id if isinstance(chapter_ref, Chapter) else None
        if chapter_ref is not None and not isinstance(chapter_ref, Chapter):
            return None             # new chapter: no existing lesson can be in it
        for lesson in Lesson.query.filter_by(chapter_id=cid).all():
            if _key(lesson.title) == k:
                return lesson
        return None

    def _decide(self, item: Item, existing):
        if existing is None:
            item.action = "create"
            return
        item.target = existing
        if self.on_duplicate == "skip":
            item.action = "skip"
            item.warnings.append("Existe déjà : ignoré.")
        elif self.on_duplicate == "update":
            if can_edit_content(self.user, existing):
                item.action = "update"
            else:
                item.action = "skip"
                item.warnings.append("Existe déjà et appartient à un autre auteur : ignoré.")
        else:
            item.action = "create"
            item.warnings.append("Un élément du même titre existe déjà : un doublon sera créé.")

    # ---- planners -------------------------------------------------------------
    def chapter(self, data, path):
        item = Item("chapter", _s(data.get("title") if isinstance(data, dict) else "", 255), path=path)
        self.items.append(item)
        if not isinstance(data, dict):
            item.action, item.title = "error", "?"
            item.errors.append("Chaque chapitre doit être un objet { … }.")
            return None
        if not self._count("chapter"):
            item.action = "error"
            item.errors.append(f"Trop de chapitres (maximum {LIMITS['chapters']} par import).")
            return None
        if not item.title:
            item.errors.append("Le titre du chapitre est obligatoire.")
        domain = _s(data.get("domain") or "biologie").lower()
        domain = {"géologie": "geologie", "biology": "biologie", "geology": "geologie"}.get(domain, domain)
        if domain not in Chapter.DOMAINS:
            item.errors.append(f"Domaine « {domain} » invalide (biologie ou geologie).")
        item.data = {"title": item.title, "title_ar": _s(data.get("title_ar"), 255), "domain": domain,
                     "position": _int(data.get("position"), 0, 0, 10_000)}
        if data.get("unit"):
            unit = next((u for u in self.units if u.slug == data["unit"] or _key(u.title) == _key(data["unit"])), None)
            if unit:
                item.data["unit_id"] = unit.id
            else:
                item.warnings.append(f"Unité « {data['unit']} » inconnue : chapitre sans unité.")
        existing = None if item.errors else self.chapters.get(_key(item.title))
        ref = existing
        if item.errors:
            item.action = "error"
        elif existing is not None:
            item.target = existing
            changed = {"title_ar": "title_ar", "domain": "domain", "position": "position", "unit": "unit_id"}
            if self.on_duplicate == "update" and self.can_structure and any(k in data for k in changed):
                item.action = "update"
                item.data = {v: item.data[v] for k, v in changed.items() if k in data and v in item.data}
            elif self.publish and self.can_structure and not existing.published:
                item.action = "update"
                item.data = {}
                item.warnings.append("Chapitre existant : il sera publié avec son contenu.")
            else:
                item.action = "skip"
                item.warnings.append("Chapitre existant : ses leçons y seront ajoutées.")
        elif not self.can_structure:
            item.action = "error"
            item.errors.append("Seul un administrateur peut créer un chapitre (structure du programme).")
        else:
            item.action = "create"
            self.new_chapters[_key(item.title)] = item
            ref = item
        for i, lesson in enumerate(data.get("lessons") or []):
            self.lesson(lesson, f"{path}.lessons[{i}]", chapter_ref=ref, chapter_failed=item.action == "error")
        for i, q in enumerate(data.get("questions") or []):
            self.question(q, f"{path}.questions[{i}]", chapter_ref=ref, chapter_failed=item.action == "error")
        for i, ex in enumerate(data.get("exercises") or []):
            self.exercise(ex, f"{path}.exercises[{i}]", chapter_ref=ref, chapter_failed=item.action == "error")
        return ref

    def lesson(self, data, path, chapter_ref=None, chapter_failed=False):
        item = Item("lesson", _s(data.get("title") if isinstance(data, dict) else "", 255), path=path)
        self.items.append(item)
        if not isinstance(data, dict):
            item.action, item.title = "error", "?"
            item.errors.append("Chaque leçon doit être un objet { … }.")
            return
        if not self._count("lesson"):
            item.action = "error"
            item.errors.append(f"Trop de leçons (maximum {LIMITS['lessons']} par import).")
            return
        if not item.title:
            item.errors.append("Le titre de la leçon est obligatoire.")
        if chapter_failed:
            item.errors.append("Son chapitre contient une erreur.")
        if chapter_ref is None and not chapter_failed:
            ref = data.get("chapter_id", data.get("chapter"))
            chapter_ref = self._resolve_chapter(ref, item)
        item.chapter_ref = chapter_ref
        item.parent = self._chapter_title(chapter_ref) if not isinstance(chapter_ref, Item) else chapter_ref.title
        if chapter_ref is None and not item.errors:
            item.warnings.append("Sans chapitre : la leçon sera « non classée ».")
        d = {"title": item.title, "title_ar": _s(data.get("title_ar"), 255),
             "key_points": _lines(data.get("key_points")), "common_mistakes": _lines(data.get("common_mistakes")),
             "position": _int(data.get("position"), 0, 0, 10_000)}
        for f in LESSON_TEXT:
            d[f] = _s(data.get(f), 500 if f == "source_note" else None)
        # Friendly aliases
        if not d["content"] and data.get("body"):
            d["content"] = _s(data["body"])
        item.data = d
        if not item.errors and not (d["content"] or d["summary"]):
            item.warnings.append("Ni contenu ni résumé : l’assistant n’aura rien à lire pour cette leçon.")
        if len(d["content"]) > 400_000:
            item.errors.append("Contenu trop long (400 000 caractères maximum).")
        if item.errors:
            item.action = "error"
        else:
            k = (_key(item.title), id(chapter_ref) if isinstance(chapter_ref, Item) else getattr(chapter_ref, "id", None))
            if k in self.new_lessons:
                item.action = "error"
                item.errors.append("Leçon en double dans le fichier (même titre, même chapitre).")
            else:
                self._decide(item, self._existing_lesson(item.title, chapter_ref))
                self.new_lessons[k] = item
        lesson_ref = item if item.action in ("create", "update") else item.target
        for i, q in enumerate(data.get("questions") or []):
            self.question(q, f"{path}.questions[{i}]", chapter_ref=chapter_ref, lesson_ref=lesson_ref,
                          chapter_failed=item.action == "error")
        for i, ex in enumerate(data.get("exercises") or []):
            self.exercise(ex, f"{path}.exercises[{i}]", chapter_ref=chapter_ref, lesson_ref=lesson_ref,
                          chapter_failed=item.action == "error")
        for i, t in enumerate(data.get("terms") or []):
            self.term(t, f"{path}.terms[{i}]", lesson_ref=lesson_ref, chapter_failed=item.action == "error")

    def _answer(self, raw, choices, kind, item):
        if kind == "vf" and isinstance(raw, bool):
            return [0 if raw else 1]
        if kind == "vf" and isinstance(raw, str) and _key(raw) in ("vrai", "faux", "true", "false"):
            return [0 if _key(raw) in ("vrai", "true") else 1]
        values = raw if isinstance(raw, list) else [raw]
        out = set()
        for v in values:
            if isinstance(v, bool):
                item.errors.append("Réponse invalide : utilisez l’indice (0, 1…) ou la lettre (A, B…).")
                continue
            if isinstance(v, int):
                out.add(v)
            elif isinstance(v, str) and len(v.strip()) == 1 and v.strip().upper() in LETTERS:
                out.add(LETTERS.index(v.strip().upper()))
            elif isinstance(v, str) and v.strip().isdigit():
                out.add(int(v.strip()))
            elif isinstance(v, str) and any(_key(c) == _key(v) for c in choices):
                out.add(next(i for i, c in enumerate(choices) if _key(c) == _key(v)))
            else:
                item.errors.append(f"Réponse « {v} » introuvable parmi les propositions.")
        answer = sorted(out)
        if not answer:
            item.errors.append("Indiquez la bonne réponse (« answer » : 0, \"B\", [0, 2]…).")
        elif any(a < 0 or a >= len(choices) for a in answer):
            item.errors.append("La bonne réponse ne correspond à aucune proposition.")
        elif kind == "vf" and len(answer) != 1:
            item.errors.append("Une question vrai/faux a une seule bonne réponse.")
        return answer

    def _chapter_for_child(self, data, item, chapter_ref, lesson_ref):
        if chapter_ref is None:
            ref = data.get("chapter_id", data.get("chapter"))
            if ref not in (None, ""):
                chapter_ref = self._resolve_chapter(ref, item)
            elif isinstance(lesson_ref, Lesson) and lesson_ref.chapter_id:
                chapter_ref = self.chapters_by_id.get(lesson_ref.chapter_id)
        if chapter_ref is None and not item.errors:
            item.errors.append("Chapitre obligatoire (« chapter » : titre du chapitre).")
        return chapter_ref

    def question(self, data, path, chapter_ref=None, lesson_ref=None, chapter_failed=False):
        item = Item("question", _s(data.get("prompt") if isinstance(data, dict) else "", 160), path=path)
        self.items.append(item)
        if not isinstance(data, dict):
            item.action, item.title = "error", "?"
            item.errors.append("Chaque question doit être un objet { … }.")
            return
        if not self._count("question"):
            item.action = "error"
            item.errors.append(f"Trop de questions (maximum {LIMITS['questions']}).")
            return
        if chapter_failed:
            item.errors.append("Son chapitre ou sa leçon contient une erreur.")
        chapter_ref = self._chapter_for_child(data, item, chapter_ref, lesson_ref) if not chapter_failed else None
        item.parent = getattr(chapter_ref, "title", "")
        kind = _s(data.get("kind") or data.get("type") or "qcm").lower()
        kind = {"vrai/faux": "vf", "vrai_faux": "vf", "truefalse": "vf", "true_false": "vf", "mcq": "qcm"}.get(kind, kind)
        prompt = _s(data.get("prompt") or data.get("question"))
        if not prompt:
            item.errors.append("L’énoncé (« prompt ») est obligatoire.")
        if kind not in Question.KINDS:
            item.errors.append("Type invalide : « qcm » ou « vf ».")
            kind = "qcm"
        choices = ["Vrai", "Faux"] if kind == "vf" else [_s(c, 1000) for c in (data.get("choices") or []) if _s(c)]
        if kind == "qcm" and not 2 <= len(choices) <= 6:
            item.errors.append("Une question doit avoir entre 2 et 6 propositions (« choices »).")
        answer = self._answer(data.get("answer", data.get("answers")), choices, kind, item) if choices else []
        item.title = prompt[:160] or "?"
        item.data = {"kind": kind, "prompt": prompt, "choices": choices, "answer": answer,
                     "explanation": _s(data.get("explanation")),
                     "difficulty": _int(data.get("difficulty"), 2, 1, 3)}
        item.chapter_ref, item.lesson_ref = chapter_ref, lesson_ref
        if item.errors:
            item.action = "error"
            return
        k = (_key(prompt), id(chapter_ref))
        if k in self.seen_questions:
            item.action = "skip"
            item.warnings.append("Question en double dans le fichier : ignorée.")
            return
        self.seen_questions.add(k)
        existing = None
        if isinstance(chapter_ref, Chapter):
            existing = next((q for q in Question.query.filter_by(chapter_id=chapter_ref.id).all()
                             if _key(q.prompt) == _key(prompt)), None)
        self._decide(item, existing)

    def exercise(self, data, path, chapter_ref=None, lesson_ref=None, chapter_failed=False):
        item = Item("exercise", _s(data.get("title") if isinstance(data, dict) else "", 255), path=path)
        self.items.append(item)
        if not isinstance(data, dict):
            item.action, item.title = "error", "?"
            item.errors.append("Chaque exercice doit être un objet { … }.")
            return
        if not self._count("exercise"):
            item.action = "error"
            item.errors.append(f"Trop d’exercices (maximum {LIMITS['exercises']}).")
            return
        if chapter_failed:
            item.errors.append("Son chapitre ou sa leçon contient une erreur.")
        chapter_ref = self._chapter_for_child(data, item, chapter_ref, lesson_ref) if not chapter_failed else None
        item.parent = getattr(chapter_ref, "title", "")
        if not item.title:
            item.errors.append("Le titre de l’exercice est obligatoire.")
        statement = _s(data.get("statement") or data.get("enonce"))
        if not statement:
            item.errors.append("L’énoncé (« statement ») est obligatoire.")
        kind = _s(data.get("kind") or "bac").lower()
        if kind not in Exercise.KINDS:
            item.warnings.append(f"Type « {kind} » inconnu : « bac » utilisé.")
            kind = "bac"
        item.data = {"title": item.title, "kind": kind, "statement": statement,
                     "correction": _s(data.get("correction")),
                     "difficulty": _int(data.get("difficulty"), 2, 1, 3),
                     "duration_min": _int(data.get("duration_min"), 20, 1, 240)}
        item.chapter_ref, item.lesson_ref = chapter_ref, lesson_ref
        if item.errors:
            item.action = "error"
            return
        k = (_key(item.title), id(chapter_ref))
        if k in self.seen_exercises:
            item.action = "skip"
            item.warnings.append("Exercice en double dans le fichier : ignoré.")
            return
        self.seen_exercises.add(k)
        existing = None
        if isinstance(chapter_ref, Chapter):
            existing = next((e for e in Exercise.query.filter_by(chapter_id=chapter_ref.id).all()
                             if _key(e.title) == _key(item.title)), None)
        self._decide(item, existing)

    def term(self, data, path, lesson_ref=None, chapter_failed=False):
        item = Item("term", _s(data.get("term_fr") or data.get("term") if isinstance(data, dict) else "", 255), path=path)
        self.items.append(item)
        if not isinstance(data, dict):
            item.action, item.title = "error", "?"
            item.errors.append("Chaque terme doit être un objet { … }.")
            return
        if not self._count("term"):
            item.action = "error"
            item.errors.append(f"Trop de termes (maximum {LIMITS['terms']}).")
            return
        if chapter_failed:
            item.errors.append("Sa leçon contient une erreur.")
        if not item.title:
            item.errors.append("Le terme en français (« term_fr ») est obligatoire.")
        if lesson_ref is None and data.get("lesson"):
            k = _key(data["lesson"])
            if self._lessons is None:
                self._lessons = {_key(le.title): le for le in Lesson.query.all()}
            lesson_ref = next((x for (t, _), x in self.new_lessons.items() if t == k), None) or self._lessons.get(k)
            if lesson_ref is None:
                item.warnings.append(f"Leçon « {data['lesson']} » introuvable : terme sans leçon.")
        item.parent = getattr(lesson_ref, "title", "")
        item.lesson_ref = lesson_ref
        item.data = {"term_fr": item.title, "term_ar": _s(data.get("term_ar"), 255),
                     "definition": _s(data.get("definition")), "simple_explanation": _s(data.get("simple_explanation")),
                     "related": _s(data.get("related") if not isinstance(data.get("related"), list)
                                   else ", ".join(map(str, data["related"])), 500),
                     "example": _s(data.get("example"))}
        if item.errors:
            item.action = "error"
            return
        k = _key(item.title)
        if k in self.seen_terms:
            item.action = "skip"
            item.warnings.append("Terme en double dans le fichier : ignoré.")
            return
        self.seen_terms.add(k)
        if self._terms is None:
            self._terms = {_key(t.term_fr): t for t in Term.query.all()}
        existing = self._terms.get(k)
        self._decide(item, existing)

    def run(self, payload: dict):
        for i, c in enumerate(payload["chapters"]):
            self.chapter(c, f"chapters[{i}]")
        for i, le in enumerate(payload["lessons"]):
            self.lesson(le, f"lessons[{i}]")
        for i, q in enumerate(payload["questions"]):
            self.question(q, f"questions[{i}]")
        for i, ex in enumerate(payload["exercises"]):
            self.exercise(ex, f"exercises[{i}]")
        for i, t in enumerate(payload["terms"]):
            self.term(t, f"terms[{i}]")
        return self

    def summary(self) -> dict:
        out = {}
        for it in self.items:
            row = out.setdefault(it.type, {"create": 0, "update": 0, "skip": 0, "error": 0})
            row[it.action] += 1
        return out


def preview(raw, user, on_duplicate="skip", publish=False) -> dict:
    planner = Planner(user, on_duplicate, publish).run(parse_payload(raw))
    errors = sum(1 for i in planner.items if i.action == "error")
    return {"summary": planner.summary(), "items": [i.to_dict() for i in planner.items], "error_count": errors,
            "writes": sum(1 for i in planner.items if i.action in ("create", "update")),
            "can_create_chapters": planner.can_structure}


# --------------------------------------------------------------------------- execution
def _flags(obj, user, publish):
    """Same rule as the forms: imported or re-imported text must be checked by a human."""
    if publish:
        obj.verified, obj.published = True, True
        if hasattr(obj, "verified_by_id"):
            obj.verified_by_id = user.id
        return
    obj.verified = False
    if hasattr(obj, "verified_by_id"):
        obj.verified_by_id = None
    if getattr(obj, "origin", "staff") != "ai_draft":
        obj.published = False


def execute(raw, user, on_duplicate="skip", publish=False, skip_invalid=False) -> dict:
    planner = Planner(user, on_duplicate, publish).run(parse_payload(raw))
    errors = [i for i in planner.items if i.action == "error"]
    if errors and not skip_invalid:
        raise ImportError_(f"{len(errors)} élément(s) contiennent des erreurs : corrigez-les ou cochez "
                           "« Importer quand même les éléments valides ».")
    made: dict[int, object] = {}       # id(Item) -> row

    def row_of(ref):
        if ref is None:
            return None
        if isinstance(ref, Item):
            return made.get(id(ref)) or ref.target
        return ref

    for it in planner.items:
        if it.action not in ("create", "update"):
            continue
        d = it.data
        if it.type == "chapter":
            row = it.target if it.action == "update" else Chapter(created_by_id=user.id, published=publish)
            for k, v in d.items():
                if it.action == "update" and k == "title":
                    continue
                setattr(row, k, v)
            if publish:
                row.published = True
            db.session.add(row)
            db.session.flush()
        elif it.type == "lesson":
            row = it.target if it.action == "update" else Lesson(created_by_id=user.id, origin="staff")
            for k, v in d.items():
                setattr(row, k, v)
            chapter = row_of(it.chapter_ref)
            row.chapter_id = chapter.id if chapter is not None else None
            _flags(row, user, publish)
            db.session.add(row)
            db.session.flush()
            retrieval.index_lesson(row)
        elif it.type in ("question", "exercise"):
            model = Question if it.type == "question" else Exercise
            row = it.target if it.action == "update" else model(created_by_id=user.id, origin="staff")
            chapter = row_of(it.chapter_ref)
            lesson = row_of(it.lesson_ref)
            row.chapter_id = chapter.id
            if lesson is not None:
                row.lesson_id = lesson.id
            if it.type == "question":
                row.kind, row.prompt, row.explanation = d["kind"], d["prompt"], d["explanation"]
                row.choices_json = json.dumps(d["choices"], ensure_ascii=False)
                row.answer_json = json.dumps(d["answer"])
                row.difficulty = d["difficulty"]
            else:
                for k, v in d.items():
                    setattr(row, k, v)
            _flags(row, user, publish)
            db.session.add(row)
            db.session.flush()
        elif it.type == "term":
            row = it.target if it.action == "update" else Term(created_by_id=user.id, origin="staff")
            for k, v in d.items():
                setattr(row, k, v)
            lesson = row_of(it.lesson_ref)
            if lesson is not None:
                row.lesson_id = lesson.id
            _flags(row, user, publish)
            db.session.add(row)
            db.session.flush()
        made[id(it)] = row
    return {"summary": planner.summary(), "written": len(made), "error_count": len(errors)}


# --------------------------------------------------------------------------- export
def export(chapter_ids: list[int] | None = None, include=("lessons", "questions", "exercises", "terms")) -> dict:
    q = Chapter.query.order_by(Chapter.domain, Chapter.position)
    if chapter_ids:
        q = q.filter(Chapter.id.in_(chapter_ids))
    chapters = []
    for c in q.all():
        entry = {"title": c.title, "title_ar": c.title_ar, "domain": c.domain, "position": c.position}
        if c.unit_id:
            unit = db.session.get(Unit, c.unit_id)
            entry["unit"] = unit.slug if unit else None
        lessons = Lesson.query.filter_by(chapter_id=c.id).order_by(Lesson.position, Lesson.id).all()
        if "lessons" in include:
            entry["lessons"] = []
            for le in lessons:
                ld = {"title": le.title, "title_ar": le.title_ar, "position": le.position, "summary": le.summary,
                      "content": le.content, "key_points": [x for x in le.key_points.split("\n") if x.strip()],
                      "common_mistakes": [x for x in le.common_mistakes.split("\n") if x.strip()],
                      "explanation_ar": le.explanation_ar, "explanation_darija": le.explanation_darija,
                      "source_note": le.source_note}
                if "terms" in include:
                    terms = Term.query.filter_by(lesson_id=le.id).order_by(Term.term_fr).all()
                    if terms:
                        ld["terms"] = [_term(t) for t in terms]
                entry["lessons"].append({k: v for k, v in ld.items() if v not in ("", [], None)} | {"title": le.title})
        if "questions" in include:
            qs = Question.query.filter_by(chapter_id=c.id).order_by(Question.id).all()
            if qs:
                entry["questions"] = [{"kind": x.kind, "prompt": x.prompt,
                                       **({"choices": x.choices} if x.kind == "qcm" else {}),
                                       "answer": x.answer if len(x.answer) > 1 else x.answer[0],
                                       "explanation": x.explanation, "difficulty": x.difficulty} for x in qs]
        if "exercises" in include:
            exs = Exercise.query.filter_by(chapter_id=c.id).order_by(Exercise.position, Exercise.id).all()
            if exs:
                entry["exercises"] = [{"title": e.title, "kind": e.kind, "difficulty": e.difficulty,
                                       "duration_min": e.duration_min, "statement": e.statement,
                                       "correction": e.correction} for e in exs]
        chapters.append(entry)
    out = {"format": FORMAT, "version": VERSION, "chapters": chapters}
    if "terms" in include and not chapter_ids:
        loose = Term.query.filter_by(lesson_id=None).order_by(Term.term_fr).all()
        if loose:
            out["terms"] = [_term(t) for t in loose]
    if "lessons" in include and not chapter_ids:
        orphans = Lesson.query.filter_by(chapter_id=None).all()
        if orphans:
            out["lessons"] = [{"title": le.title, "summary": le.summary, "content": le.content} for le in orphans]
    return out


def _term(t: Term) -> dict:
    d = {"term_fr": t.term_fr, "term_ar": t.term_ar, "definition": t.definition,
         "simple_explanation": t.simple_explanation, "related": t.related, "example": t.example}
    return {k: v for k, v in d.items() if v}
