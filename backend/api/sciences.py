"""v9.1 free science tools: Wikipedia summaries, live earthquakes, 3D molecules, AI image creator.

Every outside call goes through services/science.py (server side, cached, trimmed). The browser
only ever talks to this site, so the strict Content-Security-Policy stays unchanged.
"""
import random
from datetime import datetime, timedelta, timezone

from flask import Blueprint, Response, current_app, jsonify, request, send_from_directory

from ..extensions import db
from ..models import GeneratedImage
from ..security import current_user, login_required, rate_limited
from ..services import science
from ..services.science import ServiceError

bp = Blueprint("sciences", __name__, url_prefix="/api/sciences")


def _err(exc: ServiceError):
    return jsonify(error=str(exc)), exc.status


def _enabled():
    return current_app.config.get("SCIENCE_APIS_ENABLED", True)


def _off():
    return jsonify(error="Les services scientifiques en ligne sont désactivés sur ce serveur."), 503


@bp.get("/config")
@login_required
def config():
    me = current_user()
    return jsonify(enabled=_enabled(), image_provider=science.image_provider(),
                   image_daily_limit=current_app.config.get("IMAGE_GEN_DAILY_LIMIT", 15),
                   image_used_today=_used_today(me.id), styles=list(science.STYLES))


# --------------------------------------------------------------------------- Wikipedia
@bp.get("/wiki")
@login_required
@rate_limited("sci-wiki", default=60)
def wiki():
    if not _enabled():
        return _off()
    try:
        data = science.wiki_summary(request.args.get("q", ""), request.args.get("lang", "fr"))
    except ServiceError as exc:
        return _err(exc)
    if not data:
        return jsonify(error="Aucun article trouvé.", found=False), 404
    if data.get("thumb"):
        data = {**data, "thumb": "/api/sciences/wiki/thumb?src=" + data["thumb"]}
    return jsonify(found=True, **data)


@bp.get("/wiki/thumb")
@login_required
@rate_limited("sci-thumb", default=120)
def wiki_thumb():
    if not _enabled():
        return _off()
    try:
        body, ctype = science.wiki_thumb(request.args.get("src", ""))
    except ServiceError as exc:
        return _err(exc)
    resp = Response(body, mimetype=ctype)
    resp.headers["Cache-Control"] = "private, max-age=604800"
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["Content-Security-Policy"] = "default-src 'none'"
    return resp


# --------------------------------------------------------------------------- earthquakes
@bp.get("/seismes")
@login_required
@rate_limited("sci-quakes", default=30)
def seismes():
    if not _enabled():
        return _off()
    try:
        return jsonify(science.quakes(request.args.get("periode", "week"), request.args.get("niveau", "4.5")))
    except ServiceError as exc:
        return _err(exc)


# --------------------------------------------------------------------------- 3D molecules
@bp.get("/pdb/<pdb_id>")
@login_required
@rate_limited("sci-pdb", default=20)
def pdb(pdb_id):
    if not _enabled():
        return _off()
    try:
        text = science.pdb_file(pdb_id)
    except ServiceError as exc:
        return _err(exc)
    resp = Response(text, mimetype="text/plain")
    resp.headers["Cache-Control"] = "private, max-age=86400"
    resp.headers["X-Content-Type-Options"] = "nosniff"
    return resp


# --------------------------------------------------------------------------- AI images
def _used_today(user_id: int) -> int:
    since = datetime.now(timezone.utc) - timedelta(hours=24)
    return GeneratedImage.query.filter(GeneratedImage.user_id == user_id, GeneratedImage.created_at >= since).count()


def _image_dict(img: GeneratedImage) -> dict:
    return {"id": img.id, "prompt": img.prompt, "style": img.style, "provider": img.provider,
            "url": f"/api/sciences/images/{img.id}/file", "created_at": img.created_at.isoformat()}


@bp.get("/images")
@login_required
def my_images():
    me = current_user()
    rows = GeneratedImage.query.filter_by(user_id=me.id).order_by(GeneratedImage.id.desc()).limit(60).all()
    return jsonify(items=[_image_dict(r) for r in rows])


@bp.post("/images")
@login_required
@rate_limited("sci-image", default=6)
def create_image():
    from ..services import profiles, security_events
    me = current_user()
    provider = science.image_provider()
    if not _enabled() or provider is None:
        return jsonify(error="Le créateur d’images n’est pas activé sur ce serveur."), 503
    limit = current_app.config.get("IMAGE_GEN_DAILY_LIMIT", 15)
    if _used_today(me.id) >= limit:
        return jsonify(error=f"Limite atteinte : {limit} images par 24 h. Réessayez plus tard."), 429
    data = request.get_json(silent=True) or {}
    style = data.get("style") if data.get("style") in science.STYLES else "schema"
    try:
        prompt = science.check_prompt(data.get("prompt") if isinstance(data.get("prompt"), str) else "")
    except ServiceError as exc:
        if exc.status == 400 and "scolaire" in str(exc):
            security_events.record("content_refused", me, "image prompt refused", commit=True)
        return _err(exc)
    seed, notice = random.randint(1, 2_000_000_000), None
    try:
        raw = science.generate_image(prompt, style, provider, seed)
    except ServiceError as exc:
        current_app.logger.warning("image provider %s failed: %s", provider, exc.detail or exc)
        # "auto": when Cloudflare is misconfigured, down or out of quota, the free fallback still answers.
        if not (exc.fallback and provider in ("cloudflare", "gemini") and (current_app.config.get("IMAGE_GEN_PROVIDER") or "auto") == "auto"):
            return _err(exc)
        if me.role != "student":
            notice = f"{exc} Image créée avec le service de secours (Pollinations). Détail : {exc.detail}"
        provider = "pollinations"
        try:
            raw = science.generate_image(prompt, style, provider, seed)
        except ServiceError as exc2:
            current_app.logger.warning("image fallback failed: %s", exc2.detail or exc2)
            return _err(exc2)
    name, err = profiles.store_image(raw, "ai_images", 1536)
    if err:
        return jsonify(error="L’image reçue n’est pas valide. Réessayez."), 502
    img = GeneratedImage(user_id=me.id, prompt=prompt, style=style, provider=provider, file=name)
    db.session.add(img)
    db.session.commit()
    return jsonify(item=_image_dict(img), used_today=_used_today(me.id), notice=notice), 201


def _mine(image_id: int) -> GeneratedImage | None:
    img = db.session.get(GeneratedImage, image_id)
    return img if img is not None and img.user_id == current_user().id else None


@bp.get("/images/<int:image_id>/file")
@login_required
def image_file(image_id):
    from ..services import profiles
    img = _mine(image_id)
    if img is None:
        return jsonify(error="Image introuvable."), 404
    resp = send_from_directory(profiles.path_of("ai_images"), img.file, mimetype="image/jpeg", max_age=0)
    resp.headers["Cache-Control"] = "private, max-age=604800"
    resp.headers["X-Content-Type-Options"] = "nosniff"
    if request.args.get("download"):
        resp.headers["Content-Disposition"] = f'attachment; filename="svt-ai-image-{img.id}.jpg"'
    return resp


@bp.delete("/images/<int:image_id>")
@login_required
def delete_image(image_id):
    from ..services import profiles
    img = _mine(image_id)
    if img is None:
        return jsonify(error="Image introuvable."), 404
    profiles.remove_image("ai_images", img.file)
    db.session.delete(img)
    db.session.commit()
    return jsonify(ok=True)
