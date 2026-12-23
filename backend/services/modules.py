"""v10.2 feature modules: the admin can switch a module off for students and/or professors.

The switch is enforced on the SERVER (a before_request hook answers 403 for the module's API
routes); the frontend only hides the matching pages. Admins and super admins always keep every
module, so a wrong switch can always be undone. Anonymous visitors count as students.
"""
import json
import re

from flask import jsonify, request

from ..models import Setting

KEY = "modules_off"
ROLES = ("student", "professor")

MODULES = {
    "assistant": {"label": "Assistant IA", "desc": "Questions sur le cours avec sources.",
                  "api": r"^/api/chat(/|$)", "pages": ["/app/assistant"]},
    "messages": {"label": "Messages", "desc": "Conversations privées et de groupe.",
                 "api": r"^/api/messages(/|$)", "pages": ["/app/messages"]},
    "calls": {"label": "Appels", "desc": "Appels audio/vidéo et appels de classe.",
              "api": r"^/api/calls(/|$)", "pages": ["/app/appels"]},
    "boards": {"label": "Tableaux SVT", "desc": "Tableau blanc partagé.",
               "api": r"^/api/boards(/|$)", "pages": ["/app/tableaux"]},
    "live": {"label": "Cours et quiz en direct", "desc": "Sessions live et quiz en direct des classes.",
             "api": r"^/api/(live-sessions|live-quiz|classes/\d+/(live-quiz|live-sessions))(/|$)", "pages": []},
    "videos": {"label": "Vidéos", "desc": "Vidéos des leçons.",
               "api": r"^/api/(videos|video-sources)(/|$)", "pages": ["/app/videos"]},
    "points": {"label": "SVT Points", "desc": "Classements, badges et récompenses (les points restent comptés).",
               "api": r"^/api/points(/|$)", "pages": ["/app/points"]},
    "atelier": {"label": "Analyse guidée", "desc": "Réponse en 3 étapes + grille BAC.",
                "api": r"^/api/atelier(/|$)", "pages": ["/app/atelier"]},
    "reasoning": {"label": "Raisonnement scientifique", "desc": "Entraînement au raisonnement corrigé pas à pas.",
                  "api": r"^/api/reasoning(/|$)", "pages": ["/app/raisonnement"]},
    "support": {"label": "Aide & support", "desc": "FAQ et demandes d'aide à l'administration.",
                "api": r"^/api/support(/|$)", "pages": ["/app/aide"]},
}
_COMPILED = {k: re.compile(v["api"]) for k, v in MODULES.items()}


def state() -> dict:
    """{module: [roles for which it is OFF]} with unknown keys/roles dropped."""
    try:
        raw = json.loads(Setting.get(KEY, "{}") or "{}")
    except ValueError:
        raw = {}
    if not isinstance(raw, dict):
        return {}
    return {k: [r for r in v if r in ROLES] for k, v in raw.items() if k in MODULES and isinstance(v, list)}


def clean(data) -> tuple[dict, str | None]:
    if not isinstance(data, dict):
        return {}, "Format invalide."
    out = {}
    for key, roles in data.items():
        if key not in MODULES:
            return {}, f"Module inconnu : {key}"
        if not isinstance(roles, list) or any(r not in ROLES for r in roles):
            return {}, f"Rôles invalides pour {key}."
        if roles:
            out[key] = sorted(set(roles))
    return out, None


def off_for_role(role: str | None) -> list[str]:
    if role in ("admin", "super_admin"):
        return []
    if role in ("moderator", "content_editor"):   # v13: staff roles use the professors' switches
        role = "professor"
    role = role if role in ROLES else "student"
    return sorted(k for k, roles in state().items() if role in roles)


def module_of(path: str) -> str | None:
    return next((k for k, rx in _COMPILED.items() if rx.match(path)), None)


def install(app) -> None:
    @app.before_request
    def _module_guard():
        if not request.path.startswith("/api/") or request.path.startswith(("/api/admin", "/api/auth")):
            return None
        module = module_of(request.path)
        if module is None:
            return None
        from ..security import current_user
        user = current_user()
        if module in off_for_role(user.role if user else None):
            return jsonify(error=f"Le module « {MODULES[module]['label']} » est désactivé par l'administration.",
                           module=module), 403
        return None
