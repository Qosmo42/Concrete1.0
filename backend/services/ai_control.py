"""v13 AI control centre: feature switches, assistant personality, subject instructions, editable
prompts for the generators, per-role daily quotas and a single place that logs every AI request.

Everything is stored in the `setting` table (JSON values). Secrets (API keys) are NOT here: they stay
in runtime_settings (encrypted, write-only). Nothing in this module is ever sent to the browser
except through admin-only endpoints.
"""
from __future__ import annotations

import json
import time
from datetime import datetime, timedelta, timezone

from flask import current_app

from ..extensions import db
from ..models import Setting, UsageLog

CONTROL_KEY = "ai.control"
PROMPTS_KEY = "ai.prompts"

FEATURES = {
    "tutor": "Tuteur IA (chat)",
    "philo_tutor": "Tuteur de philosophie (analyse, correction, génération)",
    "lesson_gen": "Génération de leçons longues",
    "exam_gen": "Génération d’examens et corrections",
    "exercise_gen": "Génération de contenu (leçons courtes, QCM, exercices) depuis Import / export",
}

DEFAULT_CONTROL = {
    "features": {k: True for k in FEATURES},
    "personality": "Bienveillant, rigoureux et pédagogue. Explique pas à pas, vérifie la compréhension, "
                   "ne donne jamais de fausse certitude et signale ce qui n’est pas dans le cours.",
    "subject_instructions": {"svt": "", "math": "", "pc": "", "anglais": "",
                             "philo": "Respecte strictement la méthodologie marocaine du 2BAC. N’invente jamais de citation."},
    # requests per user per day (0 = unlimited)
    "daily_limits": {"student": 150, "professor": 400, "moderator": 200, "content_editor": 600, "admin": 0, "super_admin": 0},
    "lesson_gen": {"max_sections": 20, "section_tokens": 3500, "default_language": "fr"},
    "exam_gen": {"default_duration": 120, "default_points": 20, "max_tokens": 6000},
}

DEFAULT_PROMPTS = {
    "lesson_outline": {
        "title": "Leçon longue — plan",
        "text": (
            "Tu es un professeur marocain expérimenté ({subject}, niveau {level}). Établis le PLAN DÉTAILLÉ d'une leçon "
            "complète et longue intitulée « {title} », en {language}. Réponds UNIQUEMENT en JSON : une liste de sections "
            "[{{\"key\": \"intro\", \"title\": \"...\", \"goal\": \"ce que la section doit couvrir\"}}]. Inclure, quand c'est "
            "pertinent : introduction complète, objectifs, prérequis, explication scientifique détaillée (plusieurs sections), "
            "terminologie et définitions, exemples détaillés, schémas décrits, tableaux, explications pas à pas, applications, "
            "erreurs fréquentes, remarques importantes, résumé, fiche de révision, préparation à l'examen, exercices "
            "d'application, corrections détaillées, ressources complémentaires. Entre 8 et {max_sections} sections.")},
    "lesson_section": {
        "title": "Leçon longue — section",
        "text": (
            "Tu rédiges UNE section d'une leçon longue ({subject}, {level}, en {language}) intitulée « {title} ».\n"
            "Plan complet :\n{outline}\n\nRésumé des sections déjà rédigées (ne pas les répéter) :\n{digest}\n\n"
            "Rédige maintenant la section « {section_title} » — objectif : {section_goal}.\n"
            "Exigences : contenu complet, détaillé et rigoureux (pas de résumé générique), Markdown avec titres ###, "
            "tableaux Markdown si utile, formules LaTeX entre $...$, schémas décrits dans un bloc « Schéma : ». "
            "N'écris pas de conclusion générale si ce n'est pas la section de conclusion. {instructions}\n"
            "Source de référence fournie par le professeur (prioritaire si présente) :\n{source}")},
    "exam_generate": {
        "title": "Examen — génération",
        "text": (
            "Tu es concepteur d'examens au Maroc ({subject}, {level}, filière {branch}). Génère un {exam_type} de "
            "{duration} minutes noté sur {points} points, en {language}, au format des devoirs et examens marocains : "
            "partie I « Restitution des connaissances », partie II « Raisonnement scientifique et communication écrite et "
            "graphique » (adapter les intitulés à la matière). Chapitres : {chapters}. {instructions}\n"
            "Réponds UNIQUEMENT en JSON valide : {{\"parts\": [{{\"title\": \"...\", \"exercises\": [{{\"title\": \"Exercice 1\", "
            "\"intro\": \"...\", \"documents\": [{{\"kind\": \"text|table\", \"caption\": \"Document 1\", \"content\": \"...\"}}], "
            "\"questions\": [{{\"text\": \"...\", \"points\": 1, \"answer\": \"correction détaillée\", \"marking\": \"barème détaillé\"}}]}}]}}]}}. "
            "La somme des points doit faire exactement {points}. Les documents doivent être plausibles et cohérents ; "
            "n'invente pas de données présentées comme officielles.")},
    "exam_correction": {
        "title": "Examen — corrigé et barème",
        "text": (
            "Pour chaque question de cet examen, rédige une correction détaillée (champ answer) et un barème précis "
            "(champ marking, répartition des points). Garde exactement la même structure JSON et les mêmes points. "
            "Examen :\n{exam_json}")},
    "philo_system": {
        "title": "Philosophie — règles du tuteur",
        "text": (
            "أنت أستاذ فلسفة مغربي لتلاميذ السنة الثانية بكالوريا. تعلّم التلميذ كيف يتفلسف وكيف يبني إنشاءً فلسفيا وفق "
            "المنهجية المغربية، ولا تكتفي بإنتاج نص. قواعد صارمة: لا تخترع أي قولة أو مرجع؛ لا تنسب فكرة لفيلسوف إلا إذا "
            "كانت من المواقف المعروفة له؛ ميّز دائما بين موقف الفيلسوف الفعلي وبين تأويلك؛ إذا كان النص ناقصا أو غامضا "
            "فقل ذلك؛ استعمل لغة عربية واضحة ومناسبة للتلميذ؛ عند ذكر فيلسوف، صُغ موقفه بأسلوبك ولا تضعه بين علامتي "
            "تنصيص إلا إذا كان النص مقدما من الأستاذ مع مصدره.")},
}


# --------------------------------------------------------------------------- storage
def _load(key: str) -> dict:
    try:
        value = json.loads(Setting.get(key, "{}") or "{}")
    except ValueError:
        value = {}
    return value if isinstance(value, dict) else {}


def control() -> dict:
    stored = _load(CONTROL_KEY)
    out = json.loads(json.dumps(DEFAULT_CONTROL))
    for k, v in stored.items():
        if k in out and isinstance(out[k], dict) and isinstance(v, dict):
            out[k].update({kk: vv for kk, vv in v.items() if kk in out[k] or k == "subject_instructions"})
        elif k in out:
            out[k] = v
    return out


def save_control(changes: dict) -> dict:
    current = control()
    errors = []
    if "features" in changes:
        if not isinstance(changes["features"], dict):
            errors.append("features")
        else:
            for k, v in changes["features"].items():
                if k in FEATURES:
                    current["features"][k] = bool(v)
    if "personality" in changes:
        current["personality"] = str(changes["personality"] or "")[:2000]
    if "subject_instructions" in changes and isinstance(changes["subject_instructions"], dict):
        for k, v in changes["subject_instructions"].items():
            if isinstance(k, str) and len(k) <= 20:
                current["subject_instructions"][k] = str(v or "")[:4000]
    if "daily_limits" in changes and isinstance(changes["daily_limits"], dict):
        for k, v in changes["daily_limits"].items():
            if k in current["daily_limits"]:
                try:
                    current["daily_limits"][k] = max(0, min(100000, int(v)))
                except (TypeError, ValueError):
                    errors.append(f"daily_limits.{k}")
    for group, limits in (("lesson_gen", {"max_sections": (3, 40), "section_tokens": (800, 8000)}),
                          ("exam_gen", {"default_duration": (15, 300), "default_points": (5, 100), "max_tokens": (1000, 12000)})):
        if group in changes and isinstance(changes[group], dict):
            for k, (lo, hi) in limits.items():
                if k in changes[group]:
                    try:
                        current[group][k] = max(lo, min(hi, int(changes[group][k])))
                    except (TypeError, ValueError):
                        errors.append(f"{group}.{k}")
            if group == "lesson_gen" and changes[group].get("default_language") in ("fr", "ar", "en"):
                current[group]["default_language"] = changes[group]["default_language"]
    if errors:
        raise ValueError("Valeurs invalides : " + ", ".join(errors))
    Setting.put(CONTROL_KEY, json.dumps(current, ensure_ascii=False))
    return current


def feature_enabled(feature: str) -> bool:
    return bool(control()["features"].get(feature, True))


def prompts() -> dict:
    stored = _load(PROMPTS_KEY)
    out = {}
    for key, spec in DEFAULT_PROMPTS.items():
        custom = stored.get(key)
        out[key] = {"key": key, "title": spec["title"], "text": custom if isinstance(custom, str) and custom.strip() else spec["text"],
                    "customized": isinstance(custom, str) and bool(custom.strip()), "default": spec["text"]}
    return out


def prompt(key: str) -> str:
    return prompts()[key]["text"]


def save_prompt(key: str, text: str | None) -> None:
    if key not in DEFAULT_PROMPTS:
        raise KeyError(key)
    stored = _load(PROMPTS_KEY)
    if text is None or not str(text).strip():
        stored.pop(key, None)
    else:
        text = str(text)[:20000]
        # Placeholders used by the code must stay, or the generator would lose its inputs.
        import re
        missing = [p for p in re.findall(r"(?<!\{)\{(\w+)\}(?!\})", DEFAULT_PROMPTS[key]["text"]) if "{" + p + "}" not in text]
        if missing:
            raise ValueError("Variables obligatoires manquantes : " + ", ".join("{" + m + "}" for m in sorted(set(missing))))
        stored[key] = text
    Setting.put(PROMPTS_KEY, json.dumps(stored, ensure_ascii=False))


def fill(key: str, **values) -> str:
    """Format a prompt; unknown placeholders are left as-is instead of crashing."""
    class _Safe(dict):
        def __missing__(self, k):
            return "{" + k + "}"
    return prompt(key).format_map(_Safe({k: ("" if v is None else v) for k, v in values.items()}))


def system_addendum(subject: str | None) -> str:
    c = control()
    parts = []
    if c.get("personality"):
        parts.append("Personnalité de l’assistant : " + c["personality"])
    if subject and c["subject_instructions"].get(subject):
        parts.append("Consignes de l’administration pour cette matière : " + c["subject_instructions"][subject])
    return "\n\n".join(parts)


def decorate(messages: list[dict], subject: str | None) -> list[dict]:
    extra = system_addendum(subject)
    if not extra or not messages:
        return messages
    out = [dict(m) for m in messages]
    if out[0].get("role") == "system" and isinstance(out[0].get("content"), str):
        out[0]["content"] = out[0]["content"] + "\n\n" + extra
    else:
        out.insert(0, {"role": "system", "content": extra})
    return out


# --------------------------------------------------------------------------- quotas & logging
def quota_error(user, feature: str) -> str | None:
    """None when the user may make one more AI request today."""
    if not feature_enabled(feature):
        return "Cette fonction IA est désactivée par l’administration."
    if user is None:
        return None
    limit = int(control()["daily_limits"].get(user.role, 0) or 0)
    if limit <= 0:
        return None
    since = datetime.now(timezone.utc) - timedelta(days=1)
    used = UsageLog.query.filter(UsageLog.user_id == user.id, UsageLog.created_at >= since).count()
    if used >= limit:
        return f"Limite quotidienne d’utilisation de l’IA atteinte ({limit} requêtes / 24 h). Réessayez plus tard."
    return None


def complete_logged(messages: list[dict], feature: str, user=None, max_tokens: int = 4000) -> tuple[str, str]:
    """ai_providers.complete + one UsageLog row (ok or error). Raises like complete()."""
    from . import ai_providers
    log = UsageLog(mode=feature, feature=feature, status="ok", user_id=user.id if user is not None else None)
    started = time.monotonic()
    try:
        text, model = ai_providers.complete(messages, max_tokens=max_tokens)
        log.model = model
        log.completion_tokens = max(1, len(text) // 4)        # estimate: complete() does not return usage
        log.prompt_tokens = sum(len(str(m.get("content", ""))) for m in messages) // 4
        return text, model
    except Exception as exc:
        log.status, log.error = "error", f"{exc.__class__.__name__}: {exc}"[:2000]
        raise
    finally:
        log.latency_ms = int((time.monotonic() - started) * 1000)
        db.session.add(log)
        try:
            db.session.commit()
        except Exception:
            db.session.rollback()
            current_app.logger.warning("could not save AI usage log", exc_info=True)


def parse_json(text: str):
    """Extract the first JSON object/array from a model answer (models often add ``` fences)."""
    t = text.strip()
    if t.startswith("```"):
        t = t.split("\n", 1)[1] if "\n" in t else t
        t = t.rsplit("```", 1)[0]
    for opener, closer in (("{", "}"), ("[", "]")):
        start = t.find(opener)
        end = t.rfind(closer)
        if start != -1 and end > start:
            candidate = t[start:end + 1]
            try:
                return json.loads(candidate)
            except ValueError:
                continue
    raise ValueError("La réponse de l’IA n’est pas un JSON valide.")
