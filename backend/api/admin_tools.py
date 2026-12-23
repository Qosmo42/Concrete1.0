"""v9.2 admin tools: integrations & API keys, bulk JSON import/export."""
import json
import smtplib
import ssl
from datetime import datetime
from pathlib import Path

import requests
from flask import Blueprint, Response, current_app, jsonify, request

from ..extensions import db
from ..security import audit, current_user, permission_required, rate_limited
from ..services import bulk_import, runtime_settings
from ..services.openrouter import CompatibleClient, NoFreeModelError, OpenRouterClient

bp = Blueprint("admin_tools", __name__, url_prefix="/api/admin")

EXAMPLE = Path(__file__).resolve().parent.parent / "seed" / "import_example.json"
MAX_IMPORT_BYTES = 15 * 1024 * 1024


def _bad(msg, code=400):
    return jsonify(error=msg), code


# =========================================================================== integrations
@bp.get("/integrations")
@permission_required("integrations.manage")
def integrations():
    return jsonify(runtime_settings.describe(current_app._get_current_object()))


@bp.put("/integrations")
@permission_required("integrations.manage")
def update_integrations():
    data = request.get_json(silent=True) or {}
    changes = data.get("changes")
    if not isinstance(changes, dict):
        return _bad("Aucune modification reçue.")
    user = current_user()
    # Changing or removing a secret is sensitive: confirm with the account password (step-up).
    if runtime_settings.secret_keys(changes) and not user.check_password(str(data.get("password", ""))[:256]):
        return _bad("Mot de passe incorrect : il est demandé pour modifier une clé ou un mot de passe.", 403)
    app = current_app._get_current_object()
    try:
        keys = runtime_settings.update(app, changes)
    except runtime_settings.SettingsError as exc:
        db.session.rollback()
        return _bad(str(exc))
    # The audit log records WHICH settings changed, never their values.
    audit("settings.update", target_label="Intégrations & API",
          details={"keys": keys, "reset": [k for k in keys if changes.get(k) is None]})
    db.session.commit()
    runtime_settings.apply(app)
    return jsonify(runtime_settings.describe(app))


def _check(service: str) -> dict:
    cfg = current_app.config
    if service == "openrouter":
        key = cfg.get("OPENROUTER_API_KEY")
        if not key:
            return {"ok": False, "message": "Aucune clé OpenRouter enregistrée."}
        r = requests.get(f"{cfg['OPENROUTER_BASE_URL']}/key", headers={"Authorization": f"Bearer {key}"}, timeout=15)
        if r.status_code == 401:
            return {"ok": False, "message": "Clé refusée par OpenRouter (401)."}
        r.raise_for_status()
        info = (r.json() or {}).get("data") or {}
        free = OpenRouterClient.from_config(cfg).free_models(force=True)
        label = info.get("label") or "clé valide"
        return {"ok": True, "message": f"Connexion réussie ({label}) · {len(free)} modèle(s) gratuit(s) disponibles."}
    if service == "gemini":
        key = cfg.get("GEMINI_API_KEY")
        if not key:
            return {"ok": False, "message": "Aucune clé Gemini enregistrée."}
        r = requests.get(f"{cfg['GEMINI_BASE_URL']}/models", headers={"Authorization": f"Bearer {key}"}, timeout=15)
        if r.status_code in (400, 401, 403):
            return {"ok": False, "message": f"Clé refusée par Google (HTTP {r.status_code})."}
        r.raise_for_status()
        ids = {str(m.get("id", "")).removeprefix("models/") for m in (r.json() or {}).get("data", [])}
        wanted = list(cfg.get("GEMINI_MODELS") or [])
        missing = [m for m in wanted if ids and m not in ids]
        msg = f"Clé valide · {len(ids)} modèle(s) accessibles."
        if missing:
            msg += f" Introuvable(s) : {', '.join(missing)} — corrigez la liste des modèles."
        return {"ok": not missing or len(missing) < len(wanted), "message": msg}
    if service == "ai_extra":
        client = CompatibleClient.from_config(cfg)
        if not client.configured:
            return {"ok": False, "message": "Renseignez l’adresse de l’API et au moins un modèle, puis enregistrez."}
        model = client.ping()
        return {"ok": True, "message": f"{client.label} répond avec le modèle {model}."}
    if service == "cloudflare":
        account, token = cfg.get("CLOUDFLARE_ACCOUNT_ID"), cfg.get("CLOUDFLARE_API_TOKEN")
        if not (account and token):
            return {"ok": False, "message": "Account ID et jeton Cloudflare nécessaires (sinon Pollinations est utilisé)."}
        headers = {"Authorization": f"Bearer {token}"}
        for url in (f"https://api.cloudflare.com/client/v4/accounts/{account}/tokens/verify",
                    "https://api.cloudflare.com/client/v4/user/tokens/verify"):
            r = requests.get(url, headers=headers, timeout=15)
            if r.status_code == 200 and (r.json() or {}).get("success"):
                status = ((r.json() or {}).get("result") or {}).get("status", "active")
                return {"ok": status == "active", "message": f"Jeton Cloudflare {status}."}
        return {"ok": False, "message": f"Jeton refusé par Cloudflare (HTTP {r.status_code})."}
    if service == "smtp":
        if not (cfg.get("SMTP_HOST") and cfg.get("SMTP_FROM")):
            return {"ok": False, "message": "Serveur SMTP et expéditeur nécessaires."}
        ctx = ssl.create_default_context()
        server = (smtplib.SMTP_SSL(cfg["SMTP_HOST"], cfg["SMTP_PORT"], timeout=15, context=ctx) if cfg.get("SMTP_SSL")
                  else smtplib.SMTP(cfg["SMTP_HOST"], cfg["SMTP_PORT"], timeout=15))
        try:
            if not cfg.get("SMTP_SSL"):
                server.starttls(context=ctx)
            if cfg.get("SMTP_USER"):
                server.login(cfg["SMTP_USER"], cfg.get("SMTP_PASSWORD") or "")
        finally:
            try:
                server.quit()
            except smtplib.SMTPException:
                pass
        return {"ok": True, "message": "Connexion et identification SMTP réussies (aucun e-mail envoyé)."}
    return {"ok": False, "message": "Service inconnu."}


@bp.post("/integrations/test")
@permission_required("integrations.manage")
def test_integration():
    service = str((request.get_json(silent=True) or {}).get("service", ""))
    try:
        result = _check(service)
    except smtplib.SMTPAuthenticationError:
        result = {"ok": False, "message": "Identifiant ou mot de passe SMTP refusé."}
    except (requests.RequestException, OSError, smtplib.SMTPException, RuntimeError, ValueError) as exc:
        result = {"ok": False, "message": f"Échec : {str(exc)[:240]}"}
    audit("settings.test", target_label=service, details={"ok": result["ok"]})
    db.session.commit()
    return jsonify(result)


# =========================================================================== bulk import
def _payload():
    """JSON can arrive as an uploaded file (any size up to 15 MB) or in a JSON body (small)."""
    file = request.files.get("file")
    if file is not None:
        raw = file.read(MAX_IMPORT_BYTES + 1)
        if len(raw) > MAX_IMPORT_BYTES:
            raise bulk_import.ImportError_("Fichier trop volumineux (15 Mo maximum). Découpez-le en plusieurs fichiers.")
        opts = request.form
    else:
        body = request.get_json(silent=True) or {}
        raw = body.get("data")
        if raw is None:
            raise bulk_import.ImportError_("Collez du JSON ou choisissez un fichier .json.")
        opts = body
    on_dup = str(opts.get("on_duplicate", "skip"))
    publish = str(opts.get("publish", "")).lower() in ("1", "true", "on")
    skip_invalid = str(opts.get("skip_invalid", "")).lower() in ("1", "true", "on")
    return raw, on_dup, publish, skip_invalid


@bp.post("/import/preview")
@permission_required("content.manage_own")
def import_preview():
    try:
        raw, on_dup, publish, _ = _payload()
        result = bulk_import.preview(raw, current_user(), on_dup, publish)
    except bulk_import.ImportError_ as exc:
        return _bad(str(exc))
    db.session.rollback()       # the planner never writes; make sure nothing lingers
    return jsonify(result)


@bp.post("/import")
@permission_required("content.manage_own")
def import_commit():
    user = current_user()
    try:
        raw, on_dup, publish, skip_invalid = _payload()
        result = bulk_import.execute(raw, user, on_dup, publish, skip_invalid)
    except bulk_import.ImportError_ as exc:
        db.session.rollback()
        return _bad(str(exc))
    audit("content.import", target_label=f"{result['written']} élément(s)",
          details={"summary": result["summary"], "on_duplicate": on_dup, "published": publish})
    db.session.commit()
    return jsonify(result), 201


@bp.get("/import/example")
@permission_required("content.manage_own")
def import_example():
    return Response(EXAMPLE.read_text(encoding="utf-8"), mimetype="application/json",
                    headers={"Content-Disposition": 'attachment; filename="svt-ai-exemple-import.json"'})


@bp.get("/export")
@permission_required("content.manage_own")
def export_content():
    ids = [int(x) for x in str(request.args.get("chapters", "")).split(",") if x.strip().isdigit()]
    include = [x for x in str(request.args.get("include", "lessons,questions,exercises,terms")).split(",")
               if x in ("lessons", "questions", "exercises", "terms")]
    data = bulk_import.export(ids or None, include or ["lessons"])
    data["exported_at"] = datetime.now().isoformat(timespec="seconds")
    audit("content.export", target_label=f"{len(data['chapters'])} chapitre(s)")
    db.session.commit()
    name = f"svt-ai-export-{datetime.now():%Y%m%d-%H%M}.json"
    return Response(json.dumps(data, ensure_ascii=False, indent=2), mimetype="application/json",
                    headers={"Content-Disposition": f'attachment; filename="{name}"'})


# =========================================================================== AI content generator
GEN_SYSTEM = """Tu es un professeur expérimenté de SVT au Maroc (2e année Bac, option SVT, BIOF).
Tu rédiges du contenu de cours EXACT, conforme au programme officiel marocain, en français clair
(phrases courtes, vocabulaire du manuel). Tu réponds UNIQUEMENT par un objet JSON valide, sans
texte autour, sans balises ```, au format suivant :
{"format":"svt-ai","version":1,"chapters":[{"title":"...","domain":"biologie|geologie","lessons":[
 {"title":"...","title_ar":"...","summary":"3-4 phrases","content":"Markdown structuré (### titres, listes, **gras**)",
  "key_points":["..."],"common_mistakes":["..."],"explanation_ar":"...","explanation_darija":"... (en lettres latines)",
  "questions":[{"kind":"qcm","prompt":"...","choices":["...","...","...","..."],"answer":"B","explanation":"...","difficulty":1}],
  "exercises":[{"title":"...","kind":"bac","difficulty":2,"duration_min":20,"statement":"Markdown","correction":"Markdown"}],
  "terms":[{"term_fr":"...","term_ar":"...","definition":"..."}]}]}]}
Les questions vrai/faux s'écrivent {"kind":"vf","prompt":"...","answer":true|false,"explanation":"..."}.
N'invente ni chiffre ni expérience douteuse ; si une donnée n'est pas certaine, ne la donne pas."""


def _extract_json(text: str):
    text = text.strip()
    if text.startswith("```"):
        text = text.split("\n", 1)[1] if "\n" in text else text
        text = text.rsplit("```", 1)[0]
    start, end = text.find("{"), text.rfind("}")
    if start < 0 or end <= start:
        raise bulk_import.ImportError_("Le modèle n’a pas renvoyé de JSON. Réessayez ou réduisez la demande.")
    return json.loads(text[start:end + 1])


@bp.post("/import/generate")
@permission_required("content.manage_own")
@rate_limited("ai-generate", default=6)
def generate_content():
    """Draft lessons / QCM with the AI, in the import format. Nothing is saved here: the result
    goes to the import preview, where the teacher reads, edits and imports it (as « non vérifié »)."""
    from ..models import Chapter, Document, Lesson
    from ..models import Chunk
    d = request.get_json(silent=True) or {}
    topic = str(d.get("topic", "")).strip()[:1500]
    chapter = str(d.get("chapter", "")).strip()[:255]
    n_lessons = min(max(int(d.get("lessons") or 1), 0), 4)
    n_q = min(max(int(d.get("questions") or 0), 0), 15)
    n_ex = min(max(int(d.get("exercises") or 0), 0), 3)
    arabic = bool(d.get("arabic", True))
    source = ""
    if d.get("lesson_id"):
        lesson = db.get_or_404(Lesson, int(d["lesson_id"]))
        source = f"Leçon existante « {lesson.title} » :\n{lesson.summary}\n{lesson.content}"[:24000]
        chapter = chapter or (lesson.chapter.title if lesson.chapter else "")
        topic = topic or lesson.title
    elif d.get("document_id"):
        doc = db.get_or_404(Document, int(d["document_id"]))
        chunks = Chunk.query.filter_by(document_id=doc.id).order_by(Chunk.page, Chunk.position).all()
        source = f"Document « {doc.title} » :\n" + "\n".join(c.text for c in chunks)[:24000]
        topic = topic or doc.title
    if not topic and not source:
        return _bad("Indiquez un sujet, une leçon ou un document.")
    if not chapter:
        return _bad("Indiquez le chapitre (existant ou nouveau).")
    existing = Chapter.query.filter(Chapter.title == chapter).first()
    ask = [f"Chapitre : « {chapter} »" + (" (il existe déjà : réutilise exactement ce titre)" if existing else ""),
           f"Sujet : {topic}" if topic else "",
           f"Rédige {n_lessons} leçon(s) complète(s)." if n_lessons else
           "Ne rédige pas de nouvelle leçon : une seule entrée de leçon avec le titre exact de la leçon source, "
           "sans content ni summary, qui porte les questions et exercices.",
           f"{n_q} question(s) de QCM ou vrai/faux par leçon, avec explication." if n_q else "Aucune question.",
           f"{n_ex} exercice(s) type BAC par leçon avec correction." if n_ex else "Aucun exercice.",
           "Ajoute title_ar, explanation_ar, explanation_darija et 2 à 4 termes du dictionnaire (term_fr, term_ar, definition)."
           if arabic else "Pas de traduction arabe.",
           "Base-toi d'abord sur ce texte source :\n" + source if source else ""]
    messages = [{"role": "system", "content": GEN_SYSTEM}, {"role": "user", "content": "\n".join(a for a in ask if a)}]
    from ..services import ai_control                    # v13: on/off switch, daily quota and request log
    if (blocked := ai_control.quota_error(current_user(), "exercise_gen")):
        return _bad(blocked, 429 if "Limite" in blocked else 503)
    try:
        text, model = ai_control.complete_logged(messages, "exercise_gen", current_user(), max_tokens=8000)
        data = _extract_json(text)
        preview = bulk_import.preview(data, current_user(), "skip", False)
    except NoFreeModelError as exc:
        return _bad(str(exc), 503)
    except (ValueError, bulk_import.ImportError_) as exc:
        return _bad(f"Réponse de l’IA inutilisable : {str(exc)[:200]}. Réessayez.", 502)
    audit("content.ai_generate", target_label=topic[:120] or chapter, details={"model": model})
    db.session.commit()
    return jsonify(data=data, model=model, preview=preview)
