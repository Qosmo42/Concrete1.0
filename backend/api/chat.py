"""Curriculum-grounded chat, streamed to the browser as Server-Sent Events."""
import json
import time

from flask import Blueprint, Response, current_app, jsonify, request, stream_with_context

from ..extensions import db
from ..models import Setting, UsageLog
from ..security import current_user, rate_limited
from ..services import ai_providers
from ..services import attachments as att_store
from ..services import retrieval
from ..services.openrouter import NoFreeModelError, OpenRouterClient
from ..services.prompts import MODES, SUBJECT_GUIDE, SUBJECT_LABELS, build_messages, detect_subject

bp = Blueprint("chat", __name__, url_prefix="/api/chat")

MAX_QUESTION_CHARS = 4000


def _client() -> OpenRouterClient:
    return OpenRouterClient.from_config(current_app.config)


def preferred_models() -> list[str]:
    stored = [m.strip() for m in Setting.get("preferred_models").split(",") if m.strip()]
    return stored or current_app.config["OPENROUTER_MODELS"]


def _sse(event: dict) -> str:
    return f"data: {json.dumps(event, ensure_ascii=False)}\n\n"


@bp.get("/status")
def status():
    client = _client()
    free = client.free_models() if client.configured else []
    return jsonify(
        configured=ai_providers.configured(),
        free_model_count=len(free),
        vision_model_count=sum(m.supports_images for m in free),
        ocr_available=att_store.tesseract_available(),
        discovery_error=client.discovery_error() if client.configured else None,
        modes=[{"id": k, "label": v["label"]} for k, v in MODES.items()],
        subjects=[{"slug": k, "label": v} for k, v in SUBJECT_LABELS.items()],
    )


@bp.post("/attachments")
@rate_limited("attach", default=10)
def upload_attachment():
    """Student file for ONE question. Not stored in the curriculum, deleted after 2 hours."""
    file = request.files.get("file")
    if not file or not file.filename:
        return jsonify(error="Aucun fichier reçu."), 400
    try:
        att = att_store.process(file.read(att_store.MAX_BYTES + 1), file.filename)
    except att_store.AttachmentError as exc:
        return jsonify(error=str(exc)), 400
    att_store.save(att, current_app.config["UPLOAD_DIR"])
    return jsonify(attachment=att.public()), 201


@bp.post("")
@rate_limited("chat", "CHAT_RATE_LIMIT_PER_MINUTE")
def chat():
    data = request.get_json(silent=True) or {}
    question = str(data.get("message", "")).strip()
    mode = data.get("mode") if data.get("mode") in MODES else "simple"
    history = data.get("history") if isinstance(data.get("history"), list) else []
    lesson_id = data.get("lesson_id") if isinstance(data.get("lesson_id"), int) else None
    from ..services import subjects as _subj      # v13: subjects created by the admin are accepted too
    subject = data.get("subject") if (data.get("subject") in SUBJECT_GUIDE or data.get("subject") in _subj.SUBJECT_SLUGS) else None
    me = current_user()
    branch = (me.branch or None) if me else None

    if not question and not data.get("attachments"):
        return jsonify(error="La question est vide."), 400
    from ..services import ai_control                      # v13: switches and daily quota from the admin
    feature = "philo_tutor" if subject == "philo" else "tutor"
    if (blocked := ai_control.quota_error(me, feature)):
        return jsonify(error=blocked), 429 if "Limite" in blocked else 503
    if len(question) > MAX_QUESTION_CHARS:
        return jsonify(error=f"La question dépasse {MAX_QUESTION_CHARS} caractères."), 400

    ids = data.get("attachments") if isinstance(data.get("attachments"), list) else []
    attached = [a for a in (att_store.load(i, current_app.config["UPLOAD_DIR"]) for i in ids[:3]) if a]
    if len(attached) < len(ids[:3]):
        return jsonify(error="Une pièce jointe a expiré ou est introuvable. Joignez-la à nouveau."), 400
    has_images = any(a.images for a in attached)
    if not question:
        question = "Analyse ce document et explique ce qu'il montre."

    top_k = current_app.config["RETRIEVAL_TOP_K"]
    # Search the course with the question AND the start of the student's document.
    search_text = question + " " + " ".join((a.text or a.ocr_text)[:600] for a in attached)
    found = retrieval.search(search_text, top_k, lesson_id=lesson_id, subject=subject)
    if lesson_id and (mode == "resume" or not found.sufficient):
        # Lesson-scoped: read the lesson itself rather than hoping keywords match.
        whole = retrieval.lesson_passages(lesson_id, limit=8)
        if whole.sources:
            found = whole
    @stream_with_context
    def generate():
        yield ": stream-open\n\n"   # flush headers immediately
        yield _sse({"type": "sources", "sources": [s.to_dict() for s in found.sources],
                    "sufficient": found.sufficient, "coverage": found.coverage})
        log = UsageLog(mode=mode, status="ok", source_count=len(found.sources), feature=feature,
                       user_id=me.id if me else None)
        tried: list[str] = []
        started = time.monotonic()
        try:
            if not ai_providers.configured():
                raise NoFreeModelError("L'assistant IA n'est pas encore configuré (aucune clé dans Admin → Intégrations & API).")
            use_images = has_images
            if has_images:
                try:
                    steps = ai_providers.plan(preferred_models(), need_images=True)
                except NoFreeModelError:
                    if not any(a.ocr_text or a.text for a in attached):
                        raise NoFreeModelError(
                            "Aucun modèle gratuit capable de lire les images n'est disponible en ce moment, "
                            "et l'OCR (Tesseract) n'est pas installé sur le serveur. Essayez un PDF contenant du "
                            "texte, ou copiez le texte du document dans votre question.")
                    use_images = False
                    unread = [a.filename for a in attached if a.images and not a.ocr_text]
                    msg = ("Aucun modèle de vision gratuit disponible : les images sont lues par OCR "
                           "(texte uniquement, schémas et graphiques non analysés).")
                    if unread:
                        msg = ("Aucun modèle de vision gratuit disponible et OCR non installé : "
                               f"{', '.join(unread)} n'a pas pu être lu. Seul le texte des autres fichiers est utilisé.")
                    yield _sse({"type": "notice", "message": msg})
                    steps = ai_providers.plan(preferred_models())
            else:
                steps = ai_providers.plan(preferred_models())
            messages = build_messages(question, mode, found, history, attachments=attached, use_images=use_images,
                                      subject=subject, branch=branch)
            messages = ai_control.decorate(messages, subject or detect_subject(question))
            yield _sse({"type": "subject", "subject": subject or detect_subject(question)})
            for event in ai_providers.stream(steps, messages, max_tokens=current_app.config.get("AI_MAX_TOKENS", 3500)):
                if event["type"] == "keepalive":
                    # SSE comment: keeps proxies and the browser from treating a slow model as a dead connection.
                    yield ": keepalive\n\n"
                    continue
                if event["type"] == "model":
                    log.model = event["model"]
                elif event["type"] == "fallback":
                    log.status = "fallback"
                    tried.append(f"{event['model']}: {event['reason']}")
                    log.error = "Modèles écartés → " + "; ".join(tried)
                elif event["type"] == "usage":
                    log.prompt_tokens = event["prompt_tokens"]
                    log.completion_tokens = event["completion_tokens"]
                    continue  # internal accounting; not needed by the UI
                elif event["type"] == "error":
                    attempts = event.pop("attempts", None)
                    log.status = "error"
                    log.error = event["message"] + (" | " + "; ".join(attempts) if attempts else "")
                yield _sse(event)
        except NoFreeModelError as exc:
            log.status, log.error = "error", str(exc)
            yield _sse({"type": "error", "code": 503, "message": str(exc)})
        except Exception as exc:  # never cut the stream without telling the student why
            current_app.logger.exception("Chat stream failed")
            log.status, log.error = "error", f"{exc.__class__.__name__}: {exc}"
            yield _sse({"type": "error", "code": 500,
                        "message": "Une erreur interne est survenue pendant la réponse. Réessayez."})
        finally:
            log.latency_ms = int((time.monotonic() - started) * 1000)
            db.session.add(log)
            db.session.commit()

    return Response(generate(), mimetype="text/event-stream",
                    headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})
