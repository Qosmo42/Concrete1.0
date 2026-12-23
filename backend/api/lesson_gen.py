"""v13 long-lesson generator (multi-stage).

Why multi-stage: free AI models cap the length of one answer. A complete lesson (introduction,
objectives, detailed explanation, examples, tables, exercises, corrections...) is therefore produced
section by section:
  1. outline (editable by the teacher);
  2. each section generated separately, with the full outline and a digest of the sections already
     written in the prompt (keeps context, avoids repeating explanations);
  3. any section can be regenerated or edited by hand;
  4. consistency check (empty / too short sections, repeated paragraphs, duplicate headings);
  5. assembly into ONE lesson draft (unpublished, unverified) — the previous text of an existing
     lesson is kept in its history. The A4 PDF is printed from /app/cours/:id/imprimer.
"""
import json
import re
from datetime import datetime, timezone

from flask import Blueprint, jsonify, request

from ..extensions import db
from ..models import Chapter, Chunk, Document, Lesson, LessonGenJob
from ..permissions import has_permission
from ..security import audit, current_user, permission_required
from ..services import ai_control, retrieval
from ..services import subjects as subj

bp = Blueprint("lesson_gen", __name__, url_prefix="/api/admin/lesson-gen")

LANG = {"fr": "français", "ar": "arabe", "en": "anglais"}
DEFAULT_OUTLINE = [
    ("intro", "Introduction", "Situer la leçon, problème posé, intérêt"),
    ("objectives", "Objectifs d’apprentissage", "Ce que l’élève saura faire"),
    ("prerequisites", "Prérequis", "Notions à maîtriser avant"),
    ("explanation-1", "Explication scientifique détaillée (1)", "Première grande partie du cours"),
    ("explanation-2", "Explication scientifique détaillée (2)", "Deuxième grande partie du cours"),
    ("terminology", "Terminologie et définitions", "Vocabulaire précis, définitions"),
    ("examples", "Exemples détaillés", "Exemples travaillés pas à pas"),
    ("tables", "Schémas et tableaux", "Tableaux comparatifs, schémas décrits"),
    ("applications", "Applications", "Applications concrètes"),
    ("mistakes", "Erreurs fréquentes et remarques importantes", "Pièges de l’examen"),
    ("summary", "Résumé du chapitre", "Synthèse structurée"),
    ("revision", "Fiche de révision", "Points clés à retenir"),
    ("exam-prep", "Préparation à l’examen", "Méthodes, types de questions"),
    ("exercises", "Exercices d’application", "3 à 5 exercices progressifs"),
    ("corrections", "Corrections détaillées", "Corrigés complets des exercices"),
    ("resources", "Ressources complémentaires", "Pour aller plus loin"),
]


def _bad(msg, code=400):
    return jsonify(error=msg), code


def _json():
    return request.get_json(silent=True) or {}


def _can(job: LessonGenJob) -> bool:
    me = current_user()
    return has_permission(me, "content.manage_all") or job.created_by_id == me.id


def _clean_outline(items) -> list[dict]:
    out, seen = [], set()
    for i, it in enumerate(items if isinstance(items, list) else []):
        if isinstance(it, str):
            it = {"title": it}
        if not isinstance(it, dict) or not str(it.get("title", "")).strip():
            continue
        key = re.sub(r"[^a-z0-9-]+", "-", str(it.get("key") or it["title"]).lower()).strip("-")[:40] or f"s{i + 1}"
        while key in seen:
            key = f"{key}-{i + 1}"
        seen.add(key)
        out.append({"key": key, "title": str(it["title"]).strip()[:200], "goal": str(it.get("goal") or "")[:500]})
    return out[:40]


def _words(text: str) -> int:
    return len(re.findall(r"\w+", text or ""))


def _digest(job: LessonGenJob, before_key: str) -> str:
    sections = json.loads(job.sections_json or "{}")
    parts = []
    for item in json.loads(job.outline_json or "[]"):
        if item["key"] == before_key:
            break
        content = (sections.get(item["key"]) or {}).get("content", "")
        if content:
            heads = [ln.strip("# ").strip() for ln in content.splitlines() if ln.startswith("#")][:6]
            first = " ".join(content.split())[:350]
            parts.append(f"- {item['title']} : {('; '.join(heads) + ' — ') if heads else ''}{first}…")
    return "\n".join(parts) or "(aucune section encore rédigée)"


def _sentences(text: str) -> set[str]:
    return {" ".join(s.lower().split()) for s in re.split(r"(?<=[.!?؟])\s+", text or "") if len(s.split()) >= 8}


def check(job: LessonGenJob) -> list[dict]:
    outline = json.loads(job.outline_json or "[]")
    sections = json.loads(job.sections_json or "{}")
    issues, seen_sent, seen_heads = [], {}, {}
    min_words = 60
    for item in outline:
        content = (sections.get(item["key"]) or {}).get("content", "")
        if not content.strip():
            issues.append({"key": item["key"], "level": "error", "message": f"Section « {item['title']} » vide."})
            continue
        if _words(content) < min_words:
            issues.append({"key": item["key"], "level": "warn",
                           "message": f"Section « {item['title']} » très courte ({_words(content)} mots)."})
        for s in _sentences(content):
            if s in seen_sent and seen_sent[s] != item["key"]:
                issues.append({"key": item["key"], "level": "warn",
                               "message": f"Phrase répétée dans « {item['title']} » (déjà présente plus haut) : « {s[:90]}… »"})
                break
            seen_sent.setdefault(s, item["key"])
        for ln in content.splitlines():
            if ln.startswith("#"):
                h = ln.strip("# ").strip().lower()
                if h and h in seen_heads and seen_heads[h] != item["key"]:
                    issues.append({"key": item["key"], "level": "info", "message": f"Titre « {ln.strip('# ')} » déjà utilisé."})
                seen_heads.setdefault(h, item["key"])
        if "$" in content and content.count("$") % 2:
            issues.append({"key": item["key"], "level": "warn", "message": f"Formule LaTeX non fermée dans « {item['title']} »."})
    return issues


@bp.get("")
@permission_required("ai.generate")
def list_jobs():
    me = current_user()
    q = LessonGenJob.query
    if not has_permission(me, "content.manage_all"):
        q = q.filter(LessonGenJob.created_by_id == me.id)
    return jsonify(jobs=[j.to_dict() | {"section_count": len(j.to_dict()["outline"]),
                                        "done": sum(1 for v in j.to_dict()["sections"].values() if v.get("content"))}
                         for j in q.order_by(LessonGenJob.updated_at.desc()).limit(200)],
                   default_outline=[{"key": k, "title": t, "goal": g} for k, t, g in DEFAULT_OUTLINE])


@bp.post("")
@permission_required("ai.generate")
def create_job():
    me = current_user()
    data = _json()
    title = " ".join(str(data.get("title") or "").split())[:255]
    if not title:
        return _bad("Le titre de la leçon est obligatoire.")
    slug = data.get("subject") or (subj.teacher_subjects(me) or ["svt"])[0]
    if slug not in subj.SUBJECT_SLUGS or not subj.can_teach(me, slug):
        return _bad("Matière non autorisée.")
    lang = data.get("language") or ai_control.control()["lesson_gen"]["default_language"]
    if lang not in LANG:
        return _bad("Langue invalide.")
    chapter_id = data.get("chapter_id")
    if chapter_id and not db.session.get(Chapter, int(chapter_id)):
        return _bad("Chapitre inconnu.")
    source = str(data.get("source_text") or "")[:60000]
    if data.get("source_document_id"):
        doc = db.session.get(Document, int(data["source_document_id"]))
        if doc:
            source = "\n".join(c.text for c in Chunk.query.filter_by(document_id=doc.id).order_by(Chunk.page, Chunk.position))[:60000]
    job = LessonGenJob(title=title, subject_slug=slug, chapter_id=int(chapter_id) if chapter_id else None, language=lang,
                       level=str(data.get("level") or "2BAC")[:40], instructions=str(data.get("instructions") or "")[:4000],
                       source_text=source, created_by_id=me.id)
    manual = data.get("outline")
    if manual:
        job.outline_json = json.dumps(_clean_outline(manual), ensure_ascii=False)
    elif data.get("use_default_outline", True) and not data.get("ai_outline"):
        job.outline_json = json.dumps([{"key": k, "title": t, "goal": g} for k, t, g in DEFAULT_OUTLINE], ensure_ascii=False)
    db.session.add(job)
    db.session.flush()
    if data.get("ai_outline"):
        if (blocked := ai_control.quota_error(me, "lesson_gen")):
            db.session.rollback()
            return _bad(blocked, 503)
        s = subj.subject(slug)
        prompt = ai_control.fill("lesson_outline", subject=s.name if s else slug, level=job.level, title=title,
                                 language=LANG[lang], max_sections=ai_control.control()["lesson_gen"]["max_sections"])
        if job.instructions:
            prompt += "\nConsignes du professeur : " + job.instructions
        try:
            text, _ = ai_control.complete_logged([{"role": "user", "content": prompt}], "lesson_gen", me, max_tokens=1500)
            outline = _clean_outline(ai_control.parse_json(text))
        except Exception as exc:  # noqa: BLE001
            db.session.rollback()
            return _bad(f"Plan non généré : {exc}", 503)
        if len(outline) < 3:
            db.session.rollback()
            return _bad("Le plan proposé par l’IA est trop court. Réessayez ou utilisez le plan type.", 502)
        job.outline_json = json.dumps(outline, ensure_ascii=False)
    job.status = "sections"
    audit("lesson_gen.create", job, job.title)
    db.session.commit()
    return jsonify(job=job.to_dict()), 201


@bp.get("/<int:job_id>")
@permission_required("ai.generate")
def get_job(job_id):
    job = db.get_or_404(LessonGenJob, job_id)
    if not _can(job):
        return _bad("Accès refusé.", 403)
    return jsonify(job=job.to_dict())


@bp.put("/<int:job_id>/outline")
@permission_required("ai.generate")
def put_outline(job_id):
    job = db.get_or_404(LessonGenJob, job_id)
    if not _can(job):
        return _bad("Accès refusé.", 403)
    outline = _clean_outline(_json().get("outline"))
    if not outline:
        return _bad("Le plan doit contenir au moins une section.")
    job.outline_json = json.dumps(outline, ensure_ascii=False)
    db.session.commit()
    return jsonify(job=job.to_dict())


def _set_section(job, key, content, model="", status="done"):
    sections = json.loads(job.sections_json or "{}")
    sections[key] = {"content": content, "status": status, "model": model, "words": _words(content),
                     "updated_at": datetime.now(timezone.utc).isoformat()}
    job.sections_json = json.dumps(sections, ensure_ascii=False)


@bp.post("/<int:job_id>/sections/<key>/generate")
@permission_required("ai.generate")
def generate_section(job_id, key):
    job = db.get_or_404(LessonGenJob, job_id)
    me = current_user()
    if not _can(job):
        return _bad("Accès refusé.", 403)
    outline = json.loads(job.outline_json or "[]")
    item = next((o for o in outline if o["key"] == key), None)
    if not item:
        return _bad("Section inconnue.", 404)
    if (blocked := ai_control.quota_error(me, "lesson_gen")):
        return _bad(blocked, 429 if "Limite" in blocked else 503)
    s = subj.subject(job.subject_slug)
    extra = str(_json().get("instructions") or "")[:2000]
    prompt = ai_control.fill(
        "lesson_section", subject=s.name if s else job.subject_slug, level=job.level, language=LANG.get(job.language, "français"),
        title=job.title, outline="\n".join(f"{i + 1}. {o['title']} — {o['goal']}" for i, o in enumerate(outline)),
        digest=_digest(job, key), section_title=item["title"], section_goal=item["goal"] or item["title"],
        instructions=(job.instructions + " " + extra).strip(), source=job.source_text[:12000] or "(aucune)")
    messages = [{"role": "system", "content": ("Tu es un professeur marocain expert, auteur de manuels. " +
                                               ai_control.system_addendum(job.subject_slug)).strip()},
                {"role": "user", "content": prompt}]
    try:
        text, model = ai_control.complete_logged(messages, "lesson_gen", me,
                                                 max_tokens=ai_control.control()["lesson_gen"]["section_tokens"])
    except Exception as exc:  # noqa: BLE001
        return _bad(f"Section non générée : {exc}", 503)
    job = db.session.get(LessonGenJob, job_id)     # complete_logged committed; reload
    _set_section(job, key, text.strip(), model)
    job.issues_json = json.dumps(check(job), ensure_ascii=False)
    db.session.commit()
    return jsonify(job=job.to_dict(), model=model)


@bp.put("/<int:job_id>/sections/<key>")
@permission_required("ai.generate")
def edit_section(job_id, key):
    job = db.get_or_404(LessonGenJob, job_id)
    if not _can(job):
        return _bad("Accès refusé.", 403)
    if key not in {o["key"] for o in json.loads(job.outline_json or "[]")}:
        return _bad("Section inconnue.", 404)
    _set_section(job, key, str(_json().get("content") or "")[:60000], "manuel", "edited")
    job.issues_json = json.dumps(check(job), ensure_ascii=False)
    db.session.commit()
    return jsonify(job=job.to_dict())


@bp.post("/<int:job_id>/check")
@permission_required("ai.generate")
def run_check(job_id):
    job = db.get_or_404(LessonGenJob, job_id)
    if not _can(job):
        return _bad("Accès refusé.", 403)
    job.issues_json = json.dumps(check(job), ensure_ascii=False)
    db.session.commit()
    return jsonify(issues=json.loads(job.issues_json))


@bp.post("/<int:job_id>/assemble")
@permission_required("ai.generate")
def assemble(job_id):
    job = db.get_or_404(LessonGenJob, job_id)
    me = current_user()
    if not _can(job):
        return _bad("Accès refusé.", 403)
    outline = json.loads(job.outline_json or "[]")
    sections = json.loads(job.sections_json or "{}")
    body = []
    for o in outline:
        content = (sections.get(o["key"]) or {}).get("content", "").strip()
        if content:
            body.append(f"## {o['title']}\n\n{content}")
    if not body:
        return _bad("Aucune section rédigée.")
    errors = [i for i in check(job) if i["level"] == "error"]
    if errors and not _json().get("force"):
        return jsonify(error="Des sections sont vides. Générez-les ou confirmez l’assemblage partiel.", issues=errors), 409
    summary = (sections.get("summary") or {}).get("content", "")[:2000] or " ".join(body[0].split())[:600]
    content = "\n\n".join(body)
    chapter_id = _json().get("chapter_id") or job.chapter_id
    lesson = db.session.get(Lesson, job.lesson_id) if job.lesson_id else None
    if lesson is not None:
        from .admin_plus import snapshot
        snapshot(lesson, me, "edit")
        lesson.content, lesson.summary = content, summary
        lesson.verified = False
        lesson.published = False if not lesson.verified else lesson.published
    else:
        lesson = Lesson(chapter_id=int(chapter_id) if chapter_id else None, title=job.title, content=content, summary=summary,
                        origin="staff", verified=False, published=False, created_by_id=me.id,
                        source_note="Rédigé avec l’assistant IA (génération longue en plusieurs étapes) — à relire et vérifier.")
        db.session.add(lesson)
    db.session.flush()
    try:
        retrieval.index_lesson(lesson)
    except Exception:  # noqa: BLE001
        pass
    job.lesson_id = lesson.id
    job.status = "assembled"
    audit("lesson_gen.assemble", lesson, lesson.title, details={"job": job.id, "sections": len(body),
                                                                "words": _words(content)})
    db.session.commit()
    return jsonify(lesson=lesson.to_dict(), words=_words(content), job=job.to_dict())


@bp.delete("/<int:job_id>")
@permission_required("ai.generate")
def delete_job(job_id):
    job = db.get_or_404(LessonGenJob, job_id)
    if not _can(job):
        return _bad("Accès refusé.", 403)
    db.session.delete(job)       # the assembled lesson (if any) is NOT deleted
    db.session.commit()
    return jsonify(ok=True)
