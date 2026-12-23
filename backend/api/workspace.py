"""v7 workspaces: site customisation (admin, live preview in the UI) and the student's own
scientific work (Atelier scientifique tools, lab notebook, saved lab results).

Privacy: sci items are strictly per user; another user's item answers 404.
Site config: stored as one JSON value in the existing `setting` table. Every key is validated
against SITE_FIELDS, so an admin cannot inject arbitrary CSS or HTML (texts are rendered as text,
colours must be #rrggbb).
"""
import json
import os
import re

import pymupdf
from flask import Blueprint, Response, jsonify, request

from ..extensions import db
from ..models import Chapter, PersonalFile, SciItem, Setting
from ..security import audit, current_user, login_required, permission_required
from .docs import _own_file, _personal_dir

bp = Blueprint("workspace", __name__, url_prefix="/api")

SITE_KEY = "site.config"
HEX = re.compile(r"^#[0-9a-fA-F]{6}$")

# key: (type, default, limit/choices)
# v11: the SVT AI defaults, so the migration can tell "never customised" from "chosen by the admin".
OLD_SVT_DEFAULTS = {
    "brand_name": "SVT AI", "brand_sub": "2BAC SVT — Maroc",
    "tagline": "Comprendre la science. Maîtriser le savoir. Réussir le BAC.",
    "hero_title": "Votre espace de travail scientifique pour le 2BAC SVT",
    "hero_subtitle": "Cours, entraînement, laboratoire et outils scientifiques réunis au même endroit.",
    "home_welcome": "Bienvenue dans votre espace SVT.",
    "home_subtitle": "Tout le programme du 2BAC SVT, organisé en espaces de travail.",
    "accent": "#22d3ee", "accent_2": "#6366f1", "bg": "#060b18",
}

SITE_FIELDS = {
    "brand_name": ("text", "Ilmova", 40),
    "brand_sub": ("text", "Bac Maroc · 5 matières", 60),
    "tagline": ("text", "Le Bac, en pleine lumière.", 120),
    "credits_1": ("text", "Ankot Rida × Prof. Nadia Aït Hsain", 80),
    "credits_2": ("text", "Lycée Qualifiant Aït Asem · 2BAC SVT — Maroc", 80),
    "hero_title": ("text", "Toutes les matières du Bac, un seul espace pour réussir", 120),
    "hero_subtitle": ("text", "SVT, Mathématiques, Physique-Chimie, Anglais et Philosophie : cours, exercices corrigés, vidéos, "
                              "tableaux interactifs, professeurs et tuteur IA, adaptés à votre filière.", 220),
    "home_welcome": ("text", "Bienvenue sur Ilmova.", 90),
    "home_subtitle": ("text", "Vos matières, vos professeurs et votre tuteur IA, organisés selon votre filière.", 160),
    "announcement": ("text", "", 240),
    "announcement_level": ("choice", "info", ("info", "ok", "warn")),
    "accent": ("color", "#818cf8", None),
    "accent_2": ("color", "#f5a524", None),
    "bg": ("color", "#0b0e1f", None),
    "radius": ("int", 16, (6, 26)),
    "font_display": ("choice", "Space Grotesk", ("Space Grotesk", "Inter", "Georgia", "system-ui")),
    "glass": ("bool", True, None),
    "effects": ("choice", "subtle", ("off", "subtle", "rich")),
    "show_mascot": ("bool", True, None),
    "show_ai": ("bool", True, None),
    # v13: logo / favicon (set by the upload endpoints), theme, homepage, footer, contact, social links
    "logo_version": ("text", "", 20),
    "favicon_version": ("text", "", 20),
    "theme_default": ("choice", "dark", ("dark", "light", "auto")),
    "home_banner_on": ("bool", False, None),
    "home_banner_title": ("text", "", 120),
    "home_banner_text": ("text", "", 300),
    "home_banner_link": ("url", "", 300),
    "home_show_subjects": ("bool", True, None),
    "home_show_featured": ("bool", True, None),
    "home_show_stats": ("bool", True, None),
    "featured_subjects": ("slugs", [], 10),
    "featured_lessons": ("ids", [], 12),
    "featured_videos": ("ids", [], 12),
    "footer_text": ("text", "", 300),
    "contact_email": ("text", "", 120),
    "contact_phone": ("text", "", 40),
    "contact_address": ("text", "", 200),
    "social_facebook": ("url", "", 300),
    "social_instagram": ("url", "", 300),
    "social_youtube": ("url", "", 300),
    "social_tiktok": ("url", "", 300),
    "social_x": ("url", "", 300),
    "social_whatsapp": ("url", "", 300),
}


def site_defaults() -> dict:
    return {k: spec[1] for k, spec in SITE_FIELDS.items()}


def site_config() -> dict:
    stored = {}
    try:
        stored = json.loads(Setting.get(SITE_KEY, "{}") or "{}")
    except ValueError:
        stored = {}
    out = site_defaults()
    out.update({k: v for k, v in stored.items() if k in SITE_FIELDS})
    return out


def _clean_site(data: dict) -> dict:
    out, errors = {}, []
    for key, value in data.items():
        if key not in SITE_FIELDS:
            continue
        kind, _, extra = SITE_FIELDS[key]
        if kind == "text":
            value = str(value or "").strip()
            if len(value) > extra:
                errors.append(f"« {key} » : {extra} caractères maximum.")
            elif key == "brand_name" and not value:
                errors.append("Le nom du site ne peut pas être vide.")
            out[key] = value[:extra]
        elif kind == "color":
            if not isinstance(value, str) or not HEX.match(value):
                errors.append(f"« {key} » : couleur au format #rrggbb.")
            out[key] = str(value).lower()
        elif kind == "int":
            try:
                value = int(value)
            except (TypeError, ValueError):
                errors.append(f"« {key} » : nombre entier attendu.")
                continue
            out[key] = max(extra[0], min(extra[1], value))
        elif kind == "bool":
            out[key] = bool(value)
        elif kind == "url":
            value = str(value or "").strip()
            if value and not (value.startswith("https://") or value.startswith("/")) or len(value) > extra:
                errors.append(f"« {key} » : lien https:// (ou chemin du site commençant par /).")
            out[key] = value[:extra]
        elif kind in ("ids", "slugs"):
            items = value if isinstance(value, list) else str(value or "").split(",")
            items = [str(i).strip() for i in items if str(i).strip()][:extra]
            if kind == "ids":
                if not all(i.isdigit() for i in items):
                    errors.append(f"« {key} » : identifiants numériques.")
                    continue
                out[key] = [int(i) for i in items]
            else:
                out[key] = [i.lower()[:20] for i in items]
        elif kind == "choice":
            if value not in extra:
                errors.append(f"« {key} » : valeur non autorisée.")
            out[key] = value
    if errors:
        raise ValueError(" ".join(errors))
    return out


@bp.get("/site")
def get_site():
    from .admin_system import maintenance
    m = maintenance()
    cfg = site_config()
    # v13: featured items resolved for the homepage (published ones only, in the admin's order)
    from ..models import Lesson, Subject, Video
    lessons = {x.id: x for x in Lesson.query.filter(Lesson.id.in_(cfg["featured_lessons"] or [0]), Lesson.published.is_(True))}
    videos = {x.id: x for x in Video.query.filter(Video.id.in_(cfg["featured_videos"] or [0]), Video.status == "published")}
    subjects = {x.slug: x for x in Subject.query.filter(Subject.slug.in_(cfg["featured_subjects"] or ["-"]))}
    featured = {
        "lessons": [{"id": i, "title": lessons[i].title, "link": f"/app/cours/{i}"} for i in cfg["featured_lessons"] if i in lessons],
        "videos": [{"id": i, "title": videos[i].title, "link": f"/app/videos/{i}"} for i in cfg["featured_videos"] if i in videos],
        "subjects": [{"slug": k, "name": subjects[k].name, "color": subjects[k].color, "link": f"/app/matieres/{k}"}
                     for k in cfg["featured_subjects"] if k in subjects],
    }
    return jsonify(site=cfg, defaults=site_defaults(), featured=featured,
                   maintenance={"on": m["on"], "message": m["message"]})


@bp.put("/admin/site")
@permission_required("site.customize")
def put_site():
    data = request.get_json(silent=True) or {}
    try:
        clean = _clean_site(data)
    except ValueError as exc:
        return jsonify(error=str(exc)), 400
    current = site_config()
    changed = {k: v for k, v in clean.items() if current.get(k) != v}
    current.update(clean)
    defaults = site_defaults()
    Setting.put(SITE_KEY, json.dumps({k: v for k, v in current.items() if v != defaults[k]}, ensure_ascii=False))
    audit("site.customize", target_label="Apparence du site", details={"changed": sorted(changed)})
    db.session.commit()
    return jsonify(site=site_config())


@bp.post("/admin/site/reset")
@permission_required("site.customize")
def reset_site():
    Setting.put(SITE_KEY, "{}")
    audit("site.reset", target_label="Apparence du site")
    db.session.commit()
    return jsonify(site=site_config())


# --------------------------------------------------------------------------- student's scientific work
MAX_DATA = 1_500_000        # a drawing saved as a PNG data URL fits comfortably
MAX_ITEMS = 400


def _chapter(value):
    if value in (None, "", 0):
        return None
    try:
        chapter = db.session.get(Chapter, int(value))
    except (TypeError, ValueError):
        chapter = None
    return chapter.id if chapter else None


def _fill(item, data):
    if "title" in data:
        item.title = str(data.get("title") or "").strip()[:200]
    if "chapter_id" in data:
        item.chapter_id = _chapter(data.get("chapter_id"))
    if "data" in data:
        raw = json.dumps(data.get("data") or {}, ensure_ascii=False)
        if len(raw) > MAX_DATA:
            raise ValueError("Document trop volumineux (1,5 Mo maximum).")
        item.data_json = raw


@bp.get("/sci-items")
@login_required
def list_items():
    q = SciItem.query.filter_by(user_id=current_user().id)
    if kind := request.args.get("kind"):
        q = q.filter(SciItem.kind.in_(kind.split(",")))
    if (slug := request.args.get("subject")):          # v12: one subject's items + items tied to no chapter
        from ..services import subjects as subj
        ids = subj.chapter_ids(slug) or [-1]
        q = q.filter((SciItem.chapter_id.in_(ids)) | (SciItem.chapter_id.is_(None)))
    items = q.order_by(SciItem.updated_at.desc()).limit(200).all()
    return jsonify(items=[i.to_dict(with_data=request.args.get("full") == "1") for i in items])


@bp.post("/sci-items")
@login_required
def create_item():
    user = current_user()
    data = request.get_json(silent=True) or {}
    if data.get("kind") not in SciItem.KINDS:
        return jsonify(error="Type de document inconnu."), 400
    if SciItem.query.filter_by(user_id=user.id).count() >= MAX_ITEMS:
        return jsonify(error="Limite atteinte : supprimez d'anciens documents."), 400
    item = SciItem(user_id=user.id, kind=data["kind"])
    try:
        _fill(item, data)
    except ValueError as exc:
        return jsonify(error=str(exc)), 400
    if not item.title:
        item.title = "Sans titre"
    db.session.add(item)
    db.session.commit()
    return jsonify(item=item.to_dict()), 201


def _own(item_id):
    return SciItem.query.filter_by(id=item_id, user_id=current_user().id).first_or_404()


@bp.get("/sci-items/<int:item_id>")
@login_required
def get_item(item_id):
    return jsonify(item=_own(item_id).to_dict())


@bp.patch("/sci-items/<int:item_id>")
@login_required
def update_item(item_id):
    item = _own(item_id)
    try:
        _fill(item, request.get_json(silent=True) or {})
    except ValueError as exc:
        return jsonify(error=str(exc)), 400
    db.session.commit()
    return jsonify(item=item.to_dict())


@bp.delete("/sci-items/<int:item_id>")
@login_required
def delete_item(item_id):
    db.session.delete(_own(item_id))
    db.session.commit()
    return jsonify(ok=True)


# --------------------------------------------------------------------------- PDF pages as images
MAX_PAGES = 80


@bp.get("/my-files/<int:file_id>/page/<int:page>")
@login_required
def my_file_page(file_id, page):
    """Render one page of a personal PDF to PNG (PyMuPDF is already a dependency): the
    annotation tool draws on top of it, with no PDF library shipped to the browser."""
    pf: PersonalFile = _own_file(file_id)
    path = os.path.join(_personal_dir(pf.user_id), pf.stored_filename)
    if pf.kind == "image":
        with open(path, "rb") as fh:
            return Response(fh.read(), mimetype=pf.mimetype, headers={"Cache-Control": "private, max-age=600"})
    if pf.kind != "pdf":
        return jsonify(error="Seuls les PDF et les images peuvent être annotés."), 400
    with pymupdf.open(path) as doc:
        if page < 1 or page > min(doc.page_count, MAX_PAGES):
            return jsonify(error="Page introuvable."), 404
        pix = doc[page - 1].get_pixmap(dpi=110)
        png = pix.tobytes("png")
    return Response(png, mimetype="image/png", headers={"Cache-Control": "private, max-age=600"})
