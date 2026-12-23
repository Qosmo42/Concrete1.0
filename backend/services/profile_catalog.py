"""Profile customisation catalogue. The server only accepts ids from these lists, so a crafted
request cannot inject CSS, URLs or scripts into someone's page. Premium items unlocked with
SVT Points are added by the points system (phase 9) with `cost` > 0."""
import json
import re

THEMES = {   # id: (label, gradient stops, text-on-cover colour)
    "nebula": ("Nébuleuse", ["#0f172a", "#312e81", "#7c3aed"]),
    "ocean": ("Océan", ["#082f49", "#0e7490", "#22d3ee"]),
    "forest": ("Forêt", ["#052e16", "#166534", "#4ade80"]),
    "aurora": ("Aurore boréale", ["#022c22", "#0f766e", "#a78bfa"]),
    "sunset": ("Coucher de soleil", ["#431407", "#c2410c", "#f472b6"]),
    "graphite": ("Graphite", ["#0b0f17", "#1f2937", "#64748b"]),
    "cell": ("Cellule", ["#1e1b4b", "#be185d", "#fb7185"]),
    "lab": ("Laboratoire", ["#0c4a6e", "#0369a1", "#a5f3fc"]),
}
FRAMES = {
    "none": "Aucun", "ring": "Anneau", "glow": "Halo lumineux", "helix": "Double hélice",
    "leaf": "Feuille", "hex": "Hexagone (cellule)",
}
BACKGROUNDS = {
    "none": "Aucune", "particles": "Particules", "waves": "Ondes", "dna": "ADN", "cells": "Cellules", "stars": "Étoiles",
}
DECORATIONS = {"none": "Aucun"}

# Premium items, bought with SVT Points (services/points.py). kind -> id -> (label, cost, extra)
PREMIUM = {
    "theme": {
        "mitochondria": ("Mitochondrie", 300, ["#3b0764", "#9d174d", "#f97316"]),
        "volcano": ("Volcan", 300, ["#1c1917", "#7f1d1d", "#f59e0b"]),
        "coral": ("Récif corallien", 400, ["#083344", "#0d9488", "#fda4af"]),
        "galaxy": ("Galaxie", 600, ["#020617", "#4c1d95", "#38bdf8"]),
        "chlorophyll": ("Chlorophylle", 500, ["#022c22", "#15803d", "#bef264"]),
    },
    "frame": {
        "gold": ("Cadre doré", 250, None),
        "chromosome": ("Chromosomes", 400, None),
        "crystal": ("Cristal (géologie)", 400, None),
        "neuron": ("Neurone", 600, None),
    },
    "background": {
        "neurons": ("Réseau de neurones", 350, None),
        "magma": ("Magma", 350, None),
        "pollen": ("Pollen", 300, None),
    },
    "decoration": {
        "microscope": ("🔬 Microscope", 150, "🔬"),
        "dna": ("🧬 ADN", 150, "🧬"),
        "leaf": ("🌿 Feuille", 100, "🌿"),
        "volcano": ("🌋 Volcan", 150, "🌋"),
        "brain": ("🧠 Cerveau", 200, "🧠"),
        "star": ("⭐ Étoile", 250, "⭐"),
        "crown": ("👑 Couronne", 800, "👑"),
    },
}
SECTIONS = ("about", "stats", "badges", "subjects", "classes")
STATS = ("streak", "lessons", "exercises", "quizzes", "average", "hours", "badges", "points")
BADGE_LAYOUTS = ("grid", "row", "showcase")
VISIBILITY = ("public", "classmates", "private")
HEX = re.compile(r"^#[0-9a-fA-F]{6}$")

DEFAULTS = {"theme": "nebula", "accent": "#22d3ee", "background": "particles", "frame": "ring", "decoration": "none",
            "sections": list(SECTIONS), "hidden_stats": [], "badge_layout": "grid", "featured_badges": []}


def theme_colors(theme_id: str) -> list[str] | None:
    if theme_id in THEMES:
        return THEMES[theme_id][1]
    item = PREMIUM["theme"].get(theme_id)
    return item[2] if item else None


def catalog(extra_unlocked: dict | None = None) -> dict:
    """Free items, plus premium ones with their price and whether this user owns them."""
    owned = extra_unlocked or {}

    def premium(kind):
        return [{"id": k, "label": v[0], "cost": v[1], "owned": k in owned.get(kind, set()),
                 **({"colors": v[2]} if kind == "theme" else {}), **({"emoji": v[2]} if kind == "decoration" else {})}
                for k, v in PREMIUM[kind].items()]
    return {"themes": [{"id": k, "label": v[0], "colors": v[1], "cost": 0} for k, v in THEMES.items()] + premium("theme"),
            "frames": [{"id": k, "label": v, "cost": 0} for k, v in FRAMES.items()] + premium("frame"),
            "backgrounds": [{"id": k, "label": v, "cost": 0} for k, v in BACKGROUNDS.items()] + premium("background"),
            "decorations": [{"id": "none", "label": "Aucun", "cost": 0, "emoji": ""}] + premium("decoration"),
            "sections": list(SECTIONS), "stats": list(STATS), "badge_layouts": list(BADGE_LAYOUTS),
            "visibility": list(VISIBILITY)}


def all_items() -> dict:
    """Every known id (display: a premium item already chosen stays valid)."""
    return {k: v | set(PREMIUM[k]) for k, v in free_items().items()}


def free_items() -> dict:
    return {"theme": set(THEMES), "frame": set(FRAMES), "background": set(BACKGROUNDS), "decoration": set(DECORATIONS)}


def load(raw: str | None) -> dict:
    try:
        data = json.loads(raw or "{}")
    except ValueError:
        data = {}
    return clean({**DEFAULTS, **(data if isinstance(data, dict) else {})}, strict=False, allowed=all_items())[0]


def clean(data: dict, strict: bool = True, allowed: dict | None = None) -> tuple[dict, str | None]:
    """Validate a customisation. strict=True returns an error for unknown values; else falls back."""
    allowed = allowed or free_items()
    out, err = {}, None

    def pick(key, ok, default):
        nonlocal err
        v = data.get(key, default)
        if ok(v):
            return v
        if strict and key in data:
            err = f"Valeur non autorisée pour « {key} »."
        return default

    out["theme"] = pick("theme", lambda v: v in allowed["theme"], DEFAULTS["theme"])
    out["frame"] = pick("frame", lambda v: v in allowed["frame"], DEFAULTS["frame"])
    out["background"] = pick("background", lambda v: v in allowed["background"], DEFAULTS["background"])
    out["decoration"] = pick("decoration", lambda v: v in allowed.get("decoration", DECORATIONS), DEFAULTS["decoration"])
    out["accent"] = pick("accent", lambda v: isinstance(v, str) and bool(HEX.match(v)), DEFAULTS["accent"])
    out["badge_layout"] = pick("badge_layout", lambda v: v in BADGE_LAYOUTS, DEFAULTS["badge_layout"])
    sections = data.get("sections", DEFAULTS["sections"])
    if not isinstance(sections, list) or not all(s in SECTIONS for s in sections) or len(set(sections)) != len(sections):
        if strict and "sections" in data:
            err = "Ordre des sections invalide."
        sections = DEFAULTS["sections"]
    out["sections"] = sections + [s for s in SECTIONS if s not in sections]
    hidden = data.get("hidden_stats", [])
    out["hidden_stats"] = sorted({h for h in hidden if h in STATS}) if isinstance(hidden, list) else []
    feat = data.get("featured_badges", [])
    out["featured_badges"] = [str(b)[:40] for b in feat][:6] if isinstance(feat, list) else []
    return out, err
