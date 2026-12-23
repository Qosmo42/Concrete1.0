"""Automated security self-check: configuration + inventory of every API route and its guard.

Used by the admin Security dashboard and by `flask --app app security-audit`. It does not
replace the attack tests in tests/test_security.py (run them with `pytest`), it complements
them: a new route added without a guard shows up here as "à vérifier".
"""
from urllib.parse import urlsplit

from flask import current_app

from ..config import WEAK_SECRET_KEYS

# Unsafe (POST/PUT/PATCH/DELETE) routes that are intentionally open to visitors, with why.
PUBLIC_WRITE = {
    "/api/auth/login": "connexion (limitée par IP + par compte)",
    "/api/auth/register": "inscription élève (limitée, désactivable)",
    "/api/auth/logout": "déconnexion",
    "/api/auth/forgot": "mot de passe oublié (réponse identique, limitée)",
    "/api/auth/reset": "lien à usage unique",
    "/api/auth/verify-email": "lien à usage unique",
    "/api/auth/2fa/login": "2e étape de connexion (session en attente requise)",
    "/api/auth/token": "connexion des applications mobiles (mêmes contrôles que /login, limitée)",
    "/api/chat": "assistant IA invité (limité par IP)",
    "/api/chat/attachments": "pièce jointe de l'assistant (limitée, contrôlée)",
    "/api/quiz/submit": "QCM d'entraînement invité (rien n'est enregistré sans compte)",
    "/api/atelier/<doc_id>/reveal": "corrigé d'un document d'entraînement",
    "/api/content/view": "v13 : comptage d'une vue de contenu publié (dédoublonné 30 min, aucune donnée renvoyée)",
    "/api/philo/detect": "v13 : détection du type de question de philosophie (calcul local, sans IA, borné)",
}
# GET routes intentionally public (published learning content, site settings).
PUBLIC_READ_PREFIXES = ("/api/health", "/api/stats", "/api/curriculum", "/api/lessons", "/api/documents",
                        "/api/terms", "/api/programme", "/api/exercises", "/api/quiz", "/api/flashcards",
                        "/api/chapters", "/api/resource-map", "/api/library", "/api/bac-exams", "/api/site",
                        "/api/atelier", "/api/auth/config", "/api/auth/me", "/api/chat/status",
                        "/api/users/<int:user_id>/photo", "/api/videos/public", "/api/push/public-key",
                        "/api/certificates/verify/",
                        "/api/subjects", "/api/branches",
                        # v13: published exam papers (answers only for staff / after submission), their images
                        # (random names), philosophy reference data, global search over published content.
                        "/api/exam-papers", "/api/exam-images/", "/api/philo/", "/api/search")   # v11: subject & branch catalogue (public learning content)   # v10.3: attestation check by its random code


def _guard(view) -> str | None:
    return getattr(view, "auth_guard", None)


def route_inventory(app=None) -> list[dict]:
    app = app or current_app
    rows = []
    for rule in app.url_map.iter_rules():
        if not rule.rule.startswith("/api/"):
            continue
        view = app.view_functions[rule.endpoint]
        guard = _guard(view)
        for method in sorted(rule.methods - {"HEAD", "OPTIONS"}):
            unsafe = method in ("POST", "PUT", "PATCH", "DELETE")
            if guard:
                status, why = "ok", guard
            elif unsafe and rule.rule in PUBLIC_WRITE:
                status, why = "public", PUBLIC_WRITE[rule.rule]
            elif not unsafe and rule.rule.startswith(PUBLIC_READ_PREFIXES):
                status, why = "public", "contenu publié / lecture publique"
            else:
                status, why = "review", "aucun garde déclaré : vérifier le contrôle dans la vue"
            rows.append({"method": method, "rule": rule.rule, "status": status, "guard": why,
                         "rate_limit": getattr(view, "rate_bucket", None)})
    return sorted(rows, key=lambda r: (r["status"] != "review", r["rule"], r["method"]))


def config_checks(app=None) -> list[dict]:
    app = app or current_app
    c = app.config
    from . import mailer, passwords
    prod = bool(c.get("SESSION_COOKIE_SECURE"))
    base = urlsplit(c.get("APP_BASE_URL", ""))
    checks = [
        ("secret_key", "Clé secrète forte (≥ 32 caractères, non publique)",
         c.get("SECRET_KEY", "") not in WEAK_SECRET_KEYS and len(c.get("SECRET_KEY", "")) >= 32, "critical"),
        ("production", "Mode production (cookies Secure, HSTS)", prod, "warning"),
        ("https", "Adresse publique en HTTPS (APP_BASE_URL)", base.scheme == "https", "warning"),
        ("debug", "Mode debug désactivé", not c.get("DEBUG"), "critical"),
        ("argon2", "Hachage Argon2id disponible", passwords.argon2_available(), "warning"),
        ("cookie_httponly", "Cookie de session HttpOnly + SameSite", bool(c.get("SESSION_COOKIE_HTTPONLY"))
         and c.get("SESSION_COOKIE_SAMESITE") in ("Lax", "Strict"), "critical"),
        ("proxy", "Proxy de confiance configuré si la plateforme est derrière un proxy (TRUST_PROXY_HOPS)",
         c.get("TRUST_PROXY_HOPS", 0) > 0 or bool(c.get("REAL_IP_HEADER")) or not prod, "info"),
        ("smtp", "Emails configurés (vérification, alertes, réinitialisation)", mailer.configured(), "info"),
        ("cors", "Aucune origine externe autorisée (CORS)", not c.get("CORS_ALLOWED_ORIGINS"), "info"),
        ("upload_limit", "Taille maximale des requêtes définie", bool(c.get("MAX_CONTENT_LENGTH")), "warning"),
        ("turn", "Serveur TURN configuré pour les réseaux stricts (optionnel)", "turn:" in (c.get("CALL_ICE_SERVERS") or ""),
         "info"),
    ]
    return [{"id": i, "label": label, "ok": bool(ok), "severity": sev} for i, label, ok, sev in checks]
