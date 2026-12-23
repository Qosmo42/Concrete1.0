"""v11 Ilmova: built-in starter library for Mathématiques, Physique-Chimie, Anglais and Philosophie.

Same rules as the SVT library (see backend/seed/__init__.py): every item is stored with
origin="ai_draft", verified=False and the note « rédigé par IA, non vérifié », so it is always shown
with that badge until a professor of the subject verifies it. INSERT-ONLY and idempotent (by slug):
a professor's corrections are never overwritten, and deleted items are not re-created once the
batch has been recorded in schema_meta.

What this library is NOT: it contains no past BAC exam and no official correction. Exercises are
original application exercises written for practice. Units and chapters follow the usual 2BAC
progression; their branch tags are a starting point that administrators can edit.
"""
import json

from ...extensions import db
from ...models import Chapter, Exercise, Lesson, Question, Term, Unit
from ...services import subjects as subj
from . import anglais, math, pc, philo

NOTE = "Contenu rédigé par IA (programme 2BAC, Maroc) — non vérifié par un professeur de la matière."
AI = dict(origin="ai_draft", verified=False, published=True)
LIBRARIES = [math, pc, anglais, philo]


def counts() -> dict:
    out = {}
    for lib in LIBRARIES:
        chapters = [c for u in lib.UNITS for c in u["chapters"]]
        out[lib.SUBJECT] = {"units": len(lib.UNITS), "chapters": len(chapters),
                            "lessons": sum(len(c["lessons"]) for c in chapters),
                            "questions": sum(len(c.get("qcm", [])) + len(c.get("vf", [])) for c in chapters),
                            "exercises": sum(len(c.get("exercises", [])) for c in chapters),
                            "terms": sum(len(c.get("terms", [])) for c in chapters)}
    return out


def load() -> dict:
    from ...services.retrieval import index_lesson
    subj.ensure_catalog()
    created = dict.fromkeys(("units", "chapters", "lessons", "questions", "exercises", "terms"), 0)
    existing_terms = {t.term_fr.lower() for t in Term.query.all()}
    for lib in LIBRARIES:
        subject = subj.subject(lib.SUBJECT)
        base = 1000 * (subject.position or 1)
        for upos, u in enumerate(lib.UNITS, start=1):
            unit = Unit.query.filter_by(slug=u["slug"]).first()
            if not unit:
                unit = Unit(slug=u["slug"], position=base + upos, domain=lib.SUBJECT, title=u["title"],
                            title_ar=u.get("title_ar", ""), source_ref=lib.SOURCE_REF, subject_id=subject.id,
                            branches=u.get("branches", ""))
                db.session.add(unit)
                db.session.flush()
                created["units"] += 1
            for cpos, c in enumerate(u["chapters"], start=1):
                chapter = Chapter.query.filter_by(slug=c["slug"]).first()
                if not chapter:
                    chapter = Chapter(slug=c["slug"], unit_id=unit.id, domain=lib.SUBJECT, title=c["title"],
                                      title_ar=c.get("title_ar", ""), position=(base + upos) * 100 + cpos,
                                      origin="ai_draft", published=True, subject_id=subject.id,
                                      branches=c.get("branches", ""))
                    db.session.add(chapter)
                    db.session.flush()
                    created["chapters"] += 1
                first = None
                for lpos, l in enumerate(c["lessons"], start=1):
                    lesson = Lesson.query.filter_by(slug=l["slug"]).first()
                    if not lesson:
                        lesson = Lesson(slug=l["slug"], chapter_id=chapter.id, position=lpos, title=l["title"],
                                        title_ar=l.get("title_ar", ""), summary=l["summary"].strip(),
                                        content=l["content"].strip(), key_points="\n".join(l.get("key_points", [])),
                                        common_mistakes="\n".join(l.get("mistakes", [])),
                                        explanation_ar=l.get("ar", "").strip(), source_note=NOTE, **AI)
                        db.session.add(lesson)
                        db.session.flush()
                        index_lesson(lesson)
                        created["lessons"] += 1
                    first = first or lesson.id
                _items(chapter, c, first, created, existing_terms)
    db.session.commit()
    return created


def _items(chapter, c, first_lesson, created, existing_terms):
    items = [(f"{c['slug']}-q{i}", "qcm", q[0], q[1], q[2], q[3], q[4] if len(q) > 4 else 2)
             for i, q in enumerate(c.get("qcm", []), 1)]
    items += [(f"{c['slug']}-vf{i}", "vf", v[0], ["Vrai", "Faux"], [0 if v[1] else 1], v[2], 2)
              for i, v in enumerate(c.get("vf", []), 1)]
    for slug, kind, prompt, choices, answer, expl, level in items:
        if Question.query.filter_by(slug=slug).first():
            continue
        db.session.add(Question(slug=slug, chapter_id=chapter.id, lesson_id=first_lesson, kind=kind, prompt=prompt,
                                choices_json=json.dumps(choices, ensure_ascii=False), answer_json=json.dumps(sorted(answer)),
                                explanation=expl, difficulty=level, **AI))
        created["questions"] += 1
    start = Exercise.query.filter_by(chapter_id=chapter.id).count()
    for epos, e in enumerate(c.get("exercises", []), start=start + 1):
        if Exercise.query.filter_by(slug=e["slug"]).first():
            continue
        db.session.add(Exercise(slug=e["slug"], chapter_id=chapter.id, lesson_id=first_lesson, title=e["title"],
                                kind=e.get("kind", "application"), difficulty=e.get("difficulty", 2),
                                duration_min=e.get("duration", 20), statement=e["statement"].strip(),
                                correction=e["correction"].strip(), position=epos, **AI))
        created["exercises"] += 1
    for t in c.get("terms", []):
        fr, ar, definition, simple = t[:4]
        if fr.lower() in existing_terms:
            continue
        existing_terms.add(fr.lower())
        db.session.add(Term(term_fr=fr, term_ar=ar, definition=definition, simple_explanation=simple,
                            example=t[4] if len(t) > 4 else "", lesson_id=first_lesson, **AI))
        created["terms"] += 1
