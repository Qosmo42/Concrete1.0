"""Parameterized geographic priority tiers for job location scoring.

Contains zero hardcoded city or state assumptions. Users configure their own
home region via ``search.location_priority``:
  - ``region_cities``: city and metro municipalities
  - ``region_label``: display label (e.g. "São Paulo e região metropolitana")
  - ``state_code``: 2-letter Brazilian UF (e.g. "sp", "mg", "pr", "rs")
  - ``state_name``: full state name (e.g. "São Paulo")
  - ``state_label``: display label for non-metro cities in the same state
  - ``state_cities``: optional list of cities in the same state
  - ``scores``: optional override mapping for tier points (0-20)
"""
from __future__ import annotations

import re
import unicodedata
from typing import Any

DEFAULT_SCORES: dict[str, int] = {
    "region": 20,
    "remote": 20,
    "state": 15,
    "country": 8,
    "unknown": 5,
    "international": 3,
}

UF_CODES: frozenset[str] = frozenset({
    "ac", "al", "ap", "am", "ba", "ce", "df", "es", "go", "ma", "mt", "ms", "mg",
    "pa", "pb", "pr", "pe", "pi", "rj", "rn", "rs", "ro", "rr", "sc", "sp", "se", "to",
})

UF_NAMES: dict[str, str] = {
    "ac": "acre",
    "al": "alagoas",
    "ap": "amapa",
    "am": "amazonas",
    "ba": "bahia",
    "ce": "ceara",
    "df": "distrito federal",
    "es": "espirito santo",
    "go": "goias",
    "ma": "maranhao",
    "mt": "mato grosso",
    "ms": "mato grosso do sul",
    "mg": "minas gerais",
    "pa": "para",
    "pb": "paraiba",
    "pr": "parana",
    "pe": "pernambuco",
    "pi": "piaui",
    "rj": "rio de janeiro",
    "rn": "rio grande do norte",
    "rs": "rio grande do sul",
    "ro": "rondonia",
    "rr": "roraima",
    "sc": "santa catarina",
    "sp": "sao paulo",
    "se": "sergipe",
    "to": "tocantins",
}

_FOREIGN_MARKERS = (
    "united states", "estados unidos", "usa", "united kingdom", "reino unido", "uk",
    "canada", "mexico", "germany", "alemanha", "france", "franca", "spain", "espanha",
    "portugal", "italy", "italia", "netherlands", "holanda", "paises baixos", "ireland",
    "irlanda", "australia", "new zealand", "singapore", "cingapura", "india", "japan",
    "japao", "south africa", "argentina", "chile", "colombia", "peru", "uruguay",
    "uruguai", "paraguay", "paraguai", "europe", "europa", "emea", "latam", "worldwide",
    "hong kong", "china", "switzerland", "suica", "belgium", "belgica", "sweden", "suecia",
)

_REMOTE_MARKERS = (
    "remoto", "remota", "remote", "home office", "trabalho remoto", "anywhere", "teletrabalho",
)


def normalize(value: str) -> str:
    """Lowercase, strip accents, and collapse whitespace."""
    text = unicodedata.normalize("NFKD", str(value or "")).encode("ascii", "ignore").decode("ascii")
    return " ".join(text.lower().split())


def _has_word(text: str, term: str) -> bool:
    folded = normalize(term)
    return bool(folded) and re.search(rf"(?<![a-z0-9]){re.escape(folded)}(?![a-z0-9])", text) is not None


def _resolve_state_code(priority: dict[str, Any]) -> str:
    code = normalize(priority.get("state_code", ""))
    if code in UF_CODES:
        return code
    name = normalize(priority.get("state_name", ""))
    for uf, uf_name in UF_NAMES.items():
        if name == uf_name:
            return uf
    return ""


def _resolve_state_name(priority: dict[str, Any], state_code: str) -> str:
    raw = normalize(priority.get("state_name", ""))
    if raw:
        return raw
    return UF_NAMES.get(state_code, "")


def _mentions_target_state(loc: str, state_code: str, state_name: str) -> bool:
    if not state_code and not state_name:
        return False
    if state_code and _has_word(loc, state_code):
        return True
    if state_name:
        if state_name == "para":
            return re.search(r",\s*para\b", loc) is not None
        return _has_word(loc, state_name)
    return False


def _mentions_other_state(loc: str, own_code: str, own_name: str) -> bool:
    tokens = set(re.findall(r"[a-z]+", loc))
    other_ufs = UF_CODES - ({own_code} if own_code else set())
    if tokens & other_ufs:
        return True
    for uf, uf_name in UF_NAMES.items():
        if uf == own_code or uf_name == own_name:
            continue
        if uf_name == "para":
            if re.search(r",\s*para\b", loc):
                return True
        elif _has_word(loc, uf_name):
            return True
    return False


def _is_foreign(loc: str) -> bool:
    return any(_has_word(loc, marker) for marker in _FOREIGN_MARKERS)


def _matches_city(loc: str, cities: list[str] | None, own_code: str, own_name: str) -> bool:
    if not cities:
        return False
    if _mentions_other_state(loc, own_code, own_name) or _is_foreign(loc):
        return False
    return any(_has_word(loc, city) for city in cities)


def _place_words(loc: str) -> str:
    text = loc
    for term in _REMOTE_MARKERS + ("brasil", "brazil", "e regiao"):
        text = re.sub(rf"(?<![a-z0-9]){re.escape(term)}(?![a-z0-9])", " ", text)
    return re.sub(r"[^a-z]+", " ", text).strip()


def tier_scores(priority: dict[str, Any] | None) -> dict[str, int]:
    """Return effective score table for each tier."""
    scores = dict(DEFAULT_SCORES)
    overrides = (priority or {}).get("scores") or {}
    if isinstance(overrides, dict):
        for key, value in overrides.items():
            if key in scores and isinstance(value, (int, float)):
                scores[key] = max(0, min(20, int(value)))
    return scores


def tier_labels(priority: dict[str, Any] | None) -> dict[str, str]:
    """Generate PT-BR display labels dynamically from ``priority``."""
    cfg = priority or {}
    region_cities = cfg.get("region_cities") or []
    region_label = str(cfg.get("region_label") or "").strip()
    if not region_label:
        region_label = f"{region_cities[0]} e região" if region_cities else "Sua região"
    state_code = _resolve_state_code(cfg)
    state_label = str(cfg.get("state_label") or "").strip()
    if not state_label:
        state_name = cfg.get("state_name") or (state_code.upper() if state_code else "Seu estado")
        state_label = f"{state_name} (outras cidades)"
    return {
        "region": region_label,
        "state": state_label,
        "remote": "Remota no Brasil",
        "country": "Outro estado do Brasil",
        "unknown": "Localização não informada",
        "international": "Internacional",
    }


def tier_descriptions(priority: dict[str, Any] | None) -> dict[str, str]:
    """Generate human-readable PT-BR fit explanations for each tier."""
    labels = tier_labels(priority)
    return {
        "region": f"{labels['region']}: sem mudança necessária.",
        "remote": "Remota no Brasil: trabalho de casa sem restrição geográfica.",
        "state": f"{labels['state']}: pede deslocamento ou mudança regional.",
        "country": "Outro estado: avalie mudança ou disponibilidade de viagem.",
        "unknown": "O anúncio não informa claramente o local: confirme antes de se candidatar.",
        "international": "Fora do Brasil: verifique fuso horário, idioma e visto.",
    }


def is_region(location: str, priority: dict[str, Any] | None) -> bool:
    """Return True if ``location`` matches the configured home region."""
    cfg = priority or {}
    own_code = _resolve_state_code(cfg)
    own_name = _resolve_state_name(cfg, own_code)
    return _matches_city(normalize(location), cfg.get("region_cities"), own_code, own_name)


def classify(job: dict[str, Any], priority: dict[str, Any] | None = None) -> tuple[str, int]:
    """Classify a job into a geographic priority tier and return ``(tier, points)``."""
    cfg = priority or {}
    scores = tier_scores(cfg)
    loc = normalize(job.get("location", ""))
    modality = normalize(job.get("modality", ""))
    remote = any(_has_word(modality, m) for m in _REMOTE_MARKERS) or any(
        _has_word(loc, m) for m in _REMOTE_MARKERS
    )
    own_code = _resolve_state_code(cfg)
    own_name = _resolve_state_name(cfg, own_code)

    if _is_foreign(loc):
        geo = "international"
    elif _matches_city(loc, cfg.get("region_cities"), own_code, own_name):
        geo = "region"
    elif _mentions_target_state(loc, own_code, own_name) and not _mentions_other_state(
        loc, own_code, own_name
    ):
        geo = "state"
    elif _matches_city(loc, cfg.get("state_cities"), own_code, own_name):
        geo = "state"
    elif not _place_words(loc):
        geo = "unknown"
    else:
        geo = "country"

    tier = geo
    if remote and geo != "international" and scores["remote"] >= scores[geo]:
        tier = "remote"
    return tier, scores[tier]
