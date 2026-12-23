"""Atelier « analyse de document »: documents, BAC grid, self-check, and an optional AI correction
(free OpenRouter models, labelled "non vérifiée")."""
from flask import Blueprint, current_app, jsonify, request

from .. import atelier
from ..models import Chapter
from ..security import current_user, limiter, login_required
from ..services import ai_providers
from ..services.openrouter import NoFreeModelError

bp = Blueprint("atelier", __name__, url_prefix="/api/atelier")
MAX_ANSWER = 4000


def _chapter_map():
    return {c.slug: c for c in Chapter.query.filter(Chapter.slug.in_([d["chapter_slug"] for d in atelier.DOCS]))}


@bp.get("")
def list_docs():
    chapters = _chapter_map()
    return jsonify(documents=[{"id": d["id"], "title": d["title"],
                               "chapter": chapters[d["chapter_slug"]].title if d["chapter_slug"] in chapters else None,
                               "chapter_id": chapters[d["chapter_slug"]].id if d["chapter_slug"] in chapters else None}
                              for d in atelier.DOCS])


def _doc(doc_id):
    doc = atelier.BY_ID.get(doc_id)
    if doc is None:
        from flask import abort
        abort(404)
    return doc


@bp.get("/<doc_id>")
def get_doc(doc_id):
    return jsonify(document=atelier.public(_doc(doc_id)))


@bp.post("/<doc_id>/reveal")
def reveal(doc_id):
    return jsonify(document=atelier.public(_doc(doc_id), with_answers=True))


@bp.post("/<doc_id>/correct")
@login_required
def ai_correct(doc_id):
    me = current_user()
    doc = _doc(doc_id)
    if not limiter.allow(f"atelier:{me.id}", 6):
        return jsonify(error="Trop de corrections demandées. Patientez une minute."), 429
    answers = (request.get_json(silent=True) or {}).get("answers") or {}
    parts = []
    for s in doc["steps"]:
        text = str(answers.get(s["key"], "")).strip()[:MAX_ANSWER]
        parts.append(f"### {s['label']} ({s['points']} pts)\nÉléments attendus : " + " ; ".join(s["expected"])
                     + f"\nRéponse de l'élève : {text or '(vide)'}")
    if not any(str(answers.get(s["key"], "")).strip() for s in doc["steps"]):
        return jsonify(error="Écrivez au moins une partie de votre réponse."), 400
    system = ("Tu es un correcteur bienveillant mais exigeant du BAC marocain de SVT (2BAC SVT, BIOF). "
              "Tu corriges une analyse de document étape par étape avec la grille fournie. Pour chaque étape : "
              "note sur le barème indiqué (demi-points autorisés), éléments présents, éléments manquants ou faux, "
              "et un conseil de rédaction (verbe de consigne respecté ? valeurs et unités citées ?). "
              "Termine par la note totale sur " + str(sum(s["points"] for s in doc["steps"])) + ". "
              "Base-toi uniquement sur les éléments attendus et le document ; n'invente aucune donnée. "
              "Réponds en français, de façon concise, en Markdown.")
    user_msg = (f"Document : {doc['title']}\n{doc['intro']}\nQuestion : {doc['question']}\n\n" + "\n\n".join(parts))
    if not ai_providers.configured():
        return jsonify(error="L'assistant IA n'est pas configuré sur ce serveur. Utilisez l'auto-correction avec la grille."), 503
    try:
        from .chat import preferred_models
        steps = ai_providers.plan(preferred_models())
    except NoFreeModelError as exc:
        return jsonify(error=str(exc)), 503
    out, model = [], None
    for event in ai_providers.stream(steps, [{"role": "system", "content": system}, {"role": "user", "content": user_msg}], max_tokens=1200):
        if event["type"] == "delta":
            out.append(event["text"])
        elif event["type"] == "model":
            model = event.get("model")
        elif event["type"] == "error":
            return jsonify(error=event.get("message", "Le modèle n'a pas répondu.")), 503
    text = "".join(out).strip()
    if not text:
        return jsonify(error="Le modèle n'a pas répondu. Réessayez."), 503
    return jsonify(correction=text, model=model, verified=False)
