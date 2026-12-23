"""Built-in 2BAC SVT library (Moroccan programme), written by an AI assistant.

Structure (units → chapters) follows the official national exam framework:
"Cadre de référence de l'examen national du baccalauréat – Sciences de la Vie et de la
Terre, filière Sciences Expérimentales, option SVT" (CNEEBAC, Ministère de l'Éducation
nationale). Unit weights are the framework's approximate exam shares.

Every item is stored with origin="ai_draft", verified=False. It is published (so students
can use it) but always shown with the badge "Contenu rédigé par IA, non vérifié" until a
professor verifies it. The loader is INSERT-ONLY and idempotent (by slug): it never
overwrites an item that already exists, so a professor's corrections are never lost.
"""
import json

from ..extensions import db
from ..models import Chapter, Exercise, Lesson, Question, Term, Unit
from . import exercises_a, exercises_b, extras, media, u1_energie, u2_genetique, u3_reproduction, u4_populations, u5_immunologie, u6_geologie

SOURCE_REF = ("Cadre de référence de l'examen national du baccalauréat — SVT, option Sciences de la "
              "Vie et de la Terre (CNEEBAC, Ministère de l'Éducation nationale, Maroc)")
UNITS = [u1_energie.UNIT, u2_genetique.UNIT, u3_reproduction.UNIT,
         u4_populations.UNIT, u5_immunologie.UNIT, u6_geologie.UNIT]
AI = dict(origin="ai_draft", verified=False, published=True)
NOTE = "Contenu rédigé par IA à partir du cadre de référence officiel — non vérifié par un professeur."


LIBRARY_VERSION = 5   # 1 = base library (v5), 2 = extras batch (master upgrade phase 2), 3 = lesson videos (v8.9),
#                       4 = 51 more exercises, 3 per chapter (v10), 5 = Ilmova: Maths, PC, Anglais, Philo (v11)
MORE_EXERCISES = {**exercises_a.EXERCISES, **exercises_b.EXERCISES}


def counts() -> dict:
    base = {"units": len(UNITS),
            "chapters": sum(len(u["chapters"]) for u in UNITS),
            "lessons": sum(len(c["lessons"]) for u in UNITS for c in u["chapters"]),
            "questions": sum(len(c.get("qcm", [])) + len(c.get("vf", [])) for u in UNITS for c in u["chapters"]),
            "exercises": sum(len(c.get("exercises", [])) for u in UNITS for c in u["chapters"]),
            "terms": sum(len(c.get("terms", [])) for u in UNITS for c in u["chapters"])}
    for key, n in extras.counts().items():
        base[key] += n
    base["exercises"] += sum(len(v) for v in MORE_EXERCISES.values())
    return base


def load_more_exercises() -> int:
    """Batch 4 (v10): insert-only, by slug; skips chapters that do not exist (deleted by staff)."""
    created = 0
    for chapter_slug, items in MORE_EXERCISES.items():
        chapter = Chapter.query.filter_by(slug=chapter_slug).first()
        if not chapter:
            continue
        first = Lesson.query.filter_by(chapter_id=chapter.id).order_by(Lesson.position).first()
        pos = (db.session.query(db.func.max(Exercise.position)).filter_by(chapter_id=chapter.id).scalar() or 0)
        for e in items:
            if Exercise.query.filter_by(slug=e["slug"]).first():
                continue
            pos += 1
            db.session.add(Exercise(slug=e["slug"], chapter_id=chapter.id, lesson_id=first.id if first else None,
                                    title=e["title"], kind=e.get("kind", "bac"), difficulty=e.get("difficulty", 2),
                                    duration_min=e.get("duration", 20), statement=e["statement"].strip(),
                                    correction=e["correction"].strip(), position=pos, **AI))
            created += 1
    db.session.commit()
    return created


def _add_items(chapter, c, first_lesson, created, existing_terms, qprefix=("q", "vf")):
    """Insert the questions, exercises and terms of one chapter dict (skip what exists)."""
    items = [(f"{c['slug']}-{qprefix[0]}{i}", "qcm", q[0], q[1], q[2], q[3], q[4] if len(q) > 4 else 2)
             for i, q in enumerate(c.get("qcm", []), 1)]
    items += [(f"{c['slug']}-{qprefix[1]}{i}", "vf", v[0], ["Vrai", "Faux"], [0 if v[1] else 1], v[2],
               v[3] if len(v) > 3 else 2) for i, v in enumerate(c.get("vf", []), 1)]
    for slug, kind, prompt, choices, answer, expl, level in items:
        if Question.query.filter_by(slug=slug).first():
            continue
        db.session.add(Question(slug=slug, chapter_id=chapter.id, lesson_id=first_lesson, kind=kind,
                                prompt=prompt, choices_json=json.dumps(choices, ensure_ascii=False),
                                answer_json=json.dumps(sorted(answer)), explanation=expl, difficulty=level, **AI))
        created["questions"] += 1

    start = Exercise.query.filter_by(chapter_id=chapter.id).count()
    for epos, e in enumerate(c.get("exercises", []), start=start + 1):
        if Exercise.query.filter_by(slug=e["slug"]).first():
            continue
        db.session.add(Exercise(slug=e["slug"], chapter_id=chapter.id, lesson_id=first_lesson,
                                title=e["title"], kind=e.get("kind", "bac"),
                                difficulty=e.get("difficulty", 2), duration_min=e.get("duration", 20),
                                statement=e["statement"].strip(), correction=e["correction"].strip(),
                                position=epos, **AI))
        created["exercises"] += 1

    for t in c.get("terms", []):
        fr, ar, definition, simple = t[:4]
        if fr.lower() in existing_terms:
            continue
        existing_terms.add(fr.lower())
        db.session.add(Term(term_fr=fr, term_ar=ar, definition=definition, simple_explanation=simple,
                            example=t[4] if len(t) > 4 else "", related=t[5] if len(t) > 5 else "",
                            lesson_id=first_lesson, **AI))
        created["terms"] += 1


def load_library(batches=(1, 2, 4)) -> dict:
    """Insert whatever is missing from the given batches. Returns how many items of each kind
    were created. Batch 1 = units, chapters, lessons and their first exercises/questions/terms;
    batch 2 = the extras (needs the chapters of batch 1, which are created if missing)."""
    from ..services.retrieval import index_lesson

    created = dict.fromkeys(("units", "chapters", "lessons", "questions", "exercises", "terms"), 0)
    existing_terms = {t.term_fr.lower() for t in Term.query.all()}
    for upos, u in enumerate(UNITS, start=1):
        unit = Unit.query.filter_by(slug=u["slug"]).first()
        if not unit:
            unit = Unit(slug=u["slug"], position=upos, domain=u["domain"], title=u["title"],
                        title_ar=u["title_ar"], exam_weight=u.get("weight"), source_ref=SOURCE_REF)
            db.session.add(unit)
            db.session.flush()
            created["units"] += 1
        for cpos, c in enumerate(u["chapters"], start=1):
            chapter = Chapter.query.filter_by(slug=c["slug"]).first()
            if not chapter:
                chapter = Chapter(slug=c["slug"], unit_id=unit.id, domain=u["domain"], title=c["title"],
                                  title_ar=c.get("title_ar", ""), position=upos * 100 + cpos,
                                  origin="ai_draft", published=True)
                db.session.add(chapter)
                db.session.flush()
                created["chapters"] += 1
            lesson_ids = []
            for lpos, l in enumerate(c["lessons"], start=1):
                lesson = Lesson.query.filter_by(slug=l["slug"]).first()
                if not lesson and 1 in batches:
                    lesson = Lesson(slug=l["slug"], chapter_id=chapter.id, position=lpos, title=l["title"],
                                    title_ar=l.get("title_ar", ""), summary=l["summary"].strip(),
                                    content=l["content"].strip(), key_points="\n".join(l.get("key_points", [])),
                                    common_mistakes="\n".join(l.get("mistakes", [])),
                                    explanation_ar=l.get("ar", "").strip(),
                                    explanation_darija=l.get("darija", "").strip(), source_note=NOTE, **AI)
                    db.session.add(lesson)
                    db.session.flush()
                    index_lesson(lesson)
                    created["lessons"] += 1
                if lesson:
                    lesson_ids.append(lesson.id)
            first_lesson = lesson_ids[0] if lesson_ids else None
            if 1 in batches:
                _add_items(chapter, c, first_lesson, created, existing_terms)
            if 2 in batches and c["slug"] in extras.EXTRAS:
                _add_items(chapter, dict(extras.EXTRAS[c["slug"]], slug=c["slug"]), first_lesson, created, existing_terms,
                           qprefix=("x", "xvf"))
    db.session.commit()
    if 4 in batches:
        created["exercises"] += load_more_exercises()
    return created


def stored_version() -> int:
    from sqlalchemy import text
    row = db.session.execute(text("SELECT value FROM schema_meta WHERE key = 'library_version'")).first()
    return int(row[0]) if row else 0


def upgrade_library() -> dict | None:
    """Load only the batches this database has not received yet (insert-only).

    A fresh database gets every batch. A database that already holds the v5 library (units
    present, no library_version recorded) only gets batch 2, so items a professor deleted from
    batch 1 are never re-created. Returns the created counts, or None when up to date."""
    from sqlalchemy import text
    from ..services import subjects as subj
    subj.ensure_catalog()
    current = stored_version()
    if current == 0 and Unit.query.count() > 0:
        current = 1
    if current >= LIBRARY_VERSION:
        if subj.backfill_svt():
            db.session.commit()
        return None
    batches = tuple(range(current + 1, LIBRARY_VERSION + 1))
    created = load_library(batches=tuple(b for b in batches if b in (1, 2))) if any(b in (1, 2) for b in batches) else {}
    if 3 in batches:
        created["videos"] = media.load_videos()
    if 4 in batches and (n := load_more_exercises()):
        created["exercises"] = created.get("exercises", 0) + n
    subj.backfill_svt()            # v11: the SVT library belongs to the SVT subject
    db.session.flush()
    if 5 in batches:
        from . import subjects as subject_library
        created["subjects"] = subject_library.load()
    db.session.execute(text("INSERT OR REPLACE INTO schema_meta(key, value) VALUES ('library_version', :v)"),
                       {"v": str(LIBRARY_VERSION)})
    db.session.commit()
    return created
