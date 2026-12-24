"""Hybrid CLI onboarding wizard generating validated data/config.yml and candidate_profile.yml."""
from __future__ import annotations

import importlib.util
import re
import unicodedata
from pathlib import Path
from typing import Any

import yaml

from vagaxcore.core.areas import area_tracks, areas_for_pack, infer_selection, resolve_selection
from vagaxcore.core.config import assemble_config, load_pack, validate_config
from vagaxcore.core.location_tiers import UF_NAMES
from vagaxcore.core.platform_utils import atomic_write_text
from vagaxcore.core.schemas import CONFIG_SCHEMA_VERSION
from vagaxcore.onboarding.cv_parser import extract_cv_text, match_cv_against_pack

LEVEL_ALIASES: dict[str, tuple[list[str], bool, bool]] = {
    "estagio": (["internship"], True, False),
    "estágio": (["internship"], True, False),
    "internship": (["internship"], True, False),
    "intern": (["internship"], True, False),
    "trainee": (["trainee"], False, True),
    "junior": (["junior", "trainee"], False, True),
    "júnior": (["junior", "trainee"], False, True),
    "jr": (["junior", "trainee"], False, True),
    "formado": (["junior", "trainee"], False, True),
    "pleno": (["mid"], False, True),
    "mid": (["mid"], False, True),
    "senior": (["senior"], False, True),
    "sênior": (["senior"], False, True),
    "sr": (["senior"], False, True),
}

SINGLE_LEVEL_MAP: dict[str, str] = {
    "estagio": "internship",
    "estágio": "internship",
    "internship": "internship",
    "intern": "internship",
    "trainee": "trainee",
    "junior": "junior",
    "júnior": "junior",
    "jr": "junior",
    "pleno": "mid",
    "mid": "mid",
    "senior": "senior",
    "sênior": "senior",
    "sr": "senior",
}

MODALITY_PREF_MAP: dict[str, str] = {
    "remoto": "remoto",
    "remota": "remoto",
    "remote": "remoto",
    "home office": "remoto",
    "hibrido": "hibrido",
    "híbrido": "hibrido",
    "hibrida": "hibrido",
    "híbrida": "hibrido",
    "hybrid": "hibrido",
    "presencial": "presencial",
    "onsite": "presencial",
    "on-site": "presencial",
}

CONTRACT_PREF_MAP: dict[str, str] = {
    "estagio": "estagio",
    "estágio": "estagio",
    "internship": "estagio",
    "trainee": "trainee",
    "clt": "clt",
    "efetivo": "clt",
    "pj": "pj",
    "pessoa juridica": "pj",
    "pessoa jurídica": "pj",
}

DEFAULT_ROLES_BY_TRACK: dict[str, list[str]] = {
    "backend": ["desenvolvedor backend", "backend developer", "engenheiro de software"],
    "frontend": ["desenvolvedor frontend", "frontend developer"],
    "fullstack": ["desenvolvedor fullstack", "fullstack developer", "desenvolvedor"],
    "mobile": ["desenvolvedor mobile", "mobile developer"],
    "cloud_devops": ["devops", "sre", "cloud engineer", "engenheiro de plataforma"],
    "data_ai": ["analista de dados", "engenheiro de dados", "data analyst", "cientista de dados"],
    "qa": ["analista de qa", "qa engineer", "tester", "testes automatizados"],
    "security": [
        "analista de segurança da informação",
        "segurança da informação",
        "cibersegurança",
        "cybersecurity",
        "cybersecurity analyst",
        "information security analyst",
        "analista soc",
        "analista de soc",
        "soc analyst",
        "blue team",
        "resposta a incidentes",
        "incident response",
        "csirt",
        "threat intelligence",
        "appsec",
        "application security",
        "product security",
        "devsecops",
        "pentest",
        "pentester",
        "segurança ofensiva",
        "red team",
        "cloud security",
        "segurança em nuvem",
        "gestão de vulnerabilidades",
        "vulnerability management",
        "analista iam",
        "analista de iam",
        "gestão de acessos",
        "analista grc",
        "analista de grc",
        "grc",
        "governança de segurança",
        "segurança de redes",
        "security engineer",
        "engenheiro de segurança da informação",
        "infosec",
    ],
}

INTERNSHIP_ROLES = [
    "estágio em desenvolvimento",
    "estágio em engenharia de software",
    "estágio em programação",
    "estágio em tecnologia",
    "estágio em ti",
    "estágio em dados",
    "software engineering intern",
    "developer intern",
    "data intern",
]


def _slug(value: str) -> str:
    folded = unicodedata.normalize("NFKD", str(value or "")).encode("ascii", "ignore").decode("ascii")
    return re.sub(r"[^a-z0-9]+", "-", folded.lower()).strip("-") or "local-profile"


def _prompt(label: str, default: str = "", *, optional: bool = False) -> str:
    if default:
        suffix = f" [{default}]"
    elif optional:
        suffix = " [Enter para pular]"
    else:
        suffix = ""
    try:
        answer = input(f"{label}{suffix}: ").strip()
    except EOFError:
        return default
    return answer or default


TRACK_ALIASES: dict[str, str] = {
    "seguranca": "security",
    "segurança": "security",
    "ciberseguranca": "security",
    "cibersegurança": "security",
    "infosec": "security",
    "appsec": "security",
    "devsecops": "security",
    "soc": "security",
    "pentest": "security",
    "grc": "security",
    "blueteam": "security",
    "blue_team": "security",
    "redteam": "security",
    "red_team": "security",
    "iam": "security",
    "dfir": "security",
    "cloudsec": "security",
    "cyber": "security",
    "cybersecurity": "security",
    "sec": "security",
    "dados": "data_ai",
    "data": "data_ai",
    "ia": "data_ai",
    "ai": "data_ai",
    "devops": "cloud_devops",
    "cloud": "cloud_devops",
    "sre": "cloud_devops",
    "testes": "qa",
    "qualidade": "qa",
}


def _normalize_tracks(raw_tracks: list[str]) -> list[str]:
    normalized: list[str] = []
    for item in raw_tracks:
        cleaned = item.strip().lower()
        if not cleaned:
            continue
        mapped = TRACK_ALIASES.get(cleaned, cleaned)
        if mapped not in normalized:
            normalized.append(mapped)
    return normalized


def _normalize_target_levels(raw_levels: list[str] | None) -> list[str]:
    if not raw_levels:
        return []
    normalized: list[str] = []
    for item in raw_levels:
        cleaned = item.strip().lower()
        if not cleaned or cleaned in ("tanto faz", "todos", "all", "any"):
            continue
        mapped = SINGLE_LEVEL_MAP.get(cleaned)
        if mapped is None:
            raise ValueError(f"Unsupported target level {item!r}")
        if mapped not in normalized:
            normalized.append(mapped)
    return normalized


def _normalize_modalities(raw_modalities: list[str] | None) -> list[str]:
    if not raw_modalities:
        return []
    normalized: list[str] = []
    for item in raw_modalities:
        cleaned = item.strip().lower()
        if not cleaned or cleaned in ("tanto faz", "todas", "todos", "all", "any"):
            return []
        mapped = MODALITY_PREF_MAP.get(cleaned)
        if mapped and mapped not in normalized:
            normalized.append(mapped)
    return normalized


def _normalize_contracts(raw_contracts: list[str] | None) -> list[str]:
    if not raw_contracts:
        return []
    normalized: list[str] = []
    for item in raw_contracts:
        cleaned = item.strip().lower()
        if not cleaned or cleaned in ("tanto faz", "todos", "todas", "all", "any"):
            return []
        mapped = CONTRACT_PREF_MAP.get(cleaned)
        if mapped and mapped not in normalized:
            normalized.append(mapped)
    return normalized


INTERNSHIP_ROLES_BY_TRACK: dict[str, list[str]] = {
    "backend": ["estágio backend", "estagio backend", "backend intern"],
    "frontend": ["estágio frontend", "estagio frontend", "frontend intern"],
    "fullstack": ["estágio fullstack", "estagio fullstack", "fullstack intern"],
    "mobile": ["estágio mobile", "estagio mobile", "mobile intern"],
    "cloud_devops": [
        "estágio devops",
        "estagio devops",
        "estágio cloud",
        "estagio cloud",
        "estágio infraestrutura",
        "devops intern",
    ],
    "data_ai": [
        "estágio em dados",
        "estagio em dados",
        "estágio ciência de dados",
        "estágio engenharia de dados",
        "data intern",
    ],
    "qa": ["estágio qa", "estagio qa", "estágio qualidade de software", "qa intern"],
    "security": [
        "estágio segurança da informação",
        "estagio seguranca da informacao",
        "estágio em segurança da informação",
        "estagio em seguranca da informacao",
        "estágio cibersegurança",
        "estagio ciberseguranca",
        "estágio em cibersegurança",
        "estagio em ciberseguranca",
        "estágio appsec",
        "estágio soc",
        "estágio blue team",
        "estágio pentest",
        "estágio red team",
        "estágio devsecops",
        "estágio cloud security",
        "estágio grc",
        "estágio iam",
        "estágio gestão de vulnerabilidades",
        "estágio infosec",
        "cybersecurity intern",
        "information security intern",
        "security intern",
    ],
}


def _default_tracks_for_pack(pack: dict[str, Any]) -> list[str]:
    configured = [str(t).strip() for t in (pack.get("default_tracks") or []) if str(t).strip()]
    if configured:
        return list(dict.fromkeys(configured))
    pack_tracks = [
        str(t.get("key") or "").strip()
        for t in (pack.get("tracks") or [])
        if isinstance(t, dict) and t.get("key")
    ]
    if pack_tracks:
        return pack_tracks[:2]
    return ["backend", "fullstack"]


def _build_target_roles(
    tracks: list[str],
    only_internships: bool,
    *,
    pack: dict[str, Any] | None = None,
) -> list[str]:
    pack_data = pack or {}
    roles_by_track = pack_data.get("default_roles_by_track") or DEFAULT_ROLES_BY_TRACK
    intern_roles_base = pack_data.get("internship_roles") or INTERNSHIP_ROLES
    intern_roles_by_track = pack_data.get("internship_roles_by_track") or INTERNSHIP_ROLES_BY_TRACK

    if only_internships:
        if tracks == ["security"] and "security" in intern_roles_by_track:
            return list(dict.fromkeys(intern_roles_by_track["security"]))
        roles = list(intern_roles_base)
        for track in tracks:
            roles.extend(intern_roles_by_track.get(track, []))
        return list(dict.fromkeys(roles))
    roles = []
    for track in tracks:
        roles.extend(roles_by_track.get(track, []))
    if not roles:
        fallback = next(iter(roles_by_track.values()), ["desenvolvedor", "software engineer"])
        roles = list(fallback)
    return list(dict.fromkeys(roles))


def build_initial_files(
    *,
    pack_name: str,
    pack: dict[str, Any],
    display_name: str,
    level: str,
    city: str,
    state_code: str,
    metro_cities: list[str] | None = None,
    tracks: list[str] | None = None,
    area: str | None = None,
    specialty: str | None = None,
    extra_exclusions: list[str] | None = None,
    affirmative_groups: list[str] | None = None,
    target_levels: list[str] | None = None,
    preferred_modalities: list[str] | None = None,
    preferred_contracts: list[str] | None = None,
    cv_match: dict[str, Any] | None = None,
    port: int = 7433,
) -> tuple[dict[str, Any], dict[str, Any]]:
    """Construct validated config and candidate profile dictionaries."""
    explicit_levels = _normalize_target_levels(target_levels)
    if explicit_levels:
        resolved_levels = explicit_levels
        only_internships = resolved_levels == ["internship"]
        exclude_internships = "internship" not in resolved_levels
    else:
        level_key = level.strip().lower()
        if level_key not in LEVEL_ALIASES:
            raise ValueError(f"Unsupported level {level!r}; choose estagio, trainee, junior, pleno, or senior")
        resolved_levels, only_internships, exclude_internships = LEVEL_ALIASES[level_key]

    norm_modalities = _normalize_modalities(preferred_modalities)
    norm_contracts = _normalize_contracts(preferred_contracts)
    if norm_contracts == ["estagio"]:
        only_internships = True
        exclude_internships = False
        if "internship" not in resolved_levels:
            resolved_levels = ["internship"]
    elif "estagio" in norm_contracts:
        exclude_internships = False

    uf = state_code.strip().lower()
    state_name = UF_NAMES.get(uf, uf.upper())
    if state_name and state_name != uf.upper():
        state_name_display = state_name.title()
    else:
        state_name_display = state_code.strip().upper()

    region_cities = list(dict.fromkeys([city.strip().lower(), *(c.strip().lower() for c in (metro_cities or []) if c.strip())]))
    region_label = f"{city.strip()} e região metropolitana" if city.strip() else "Sua região"

    selected_tracks = list(
        dict.fromkeys(tracks or (cv_match or {}).get("detected_tracks") or _default_tracks_for_pack(pack))
    )
    if specialty and not area:
        raise ValueError("Escolha uma área antes da especialidade.")
    if area:
        chosen_area, preferred = resolve_selection(pack, area, specialty or "")
        selected_tracks = list(preferred["tracks"]) if preferred else area_tracks(chosen_area)
    target_roles = _build_target_roles(selected_tracks, only_internships, pack=pack)
    if not only_internships and "internship" in resolved_levels:
        target_roles = list(
            dict.fromkeys(target_roles + _build_target_roles(selected_tracks, True, pack=pack))
        )

    matched_skills = list((cv_match or {}).get("skills") or [])
    if cv_match is not None and not matched_skills:
        raise ValueError(
            "Nenhuma das competências do pacote foi reconhecida no currículo. "
            "Revise o texto extraído e escolha um pacote adequado ao seu perfil. "
            "Nenhuma competência padrão será atribuída ao currículo importado."
        )
    if not matched_skills and not area:
        # Seed sensible pack defaults so config validates cleanly until refined.
        seed_track = selected_tracks[0]
        matched_skills = [str(k).title() for k in (pack.get("keywords", {}).get(seed_track) or [])[:6]]

    # Specialty changes ranking, never the area's collection breadth.
    security_only = area == "security" or (not area and selected_tracks == ["security"])
    has_security = "security" in selected_tracks
    if only_internships:
        gupy_tiers = (
            ["security_internship"]
            if security_only
            else (["internship", "security_internship", "core"] if has_security else ["internship", "core"])
        )
        board_tiers = (
            ["security_internship"]
            if security_only
            else (["internship", "security_internship"] if has_security else ["internship"])
        )
    elif "internship" in resolved_levels:
        gupy_tiers = (
            ["security", "security_internship"]
            if security_only
            else (["core", "tracks", "internship", "security", "security_internship"] if has_security else ["core", "tracks", "internship"])
        )
        board_tiers = (
            ["security", "security_internship"]
            if security_only
            else (["core", "internship", "security"] if has_security else ["core", "internship"])
        )
    else:
        gupy_tiers = (
            ["security"]
            if security_only
            else (["core", "tracks", "security"] if has_security else ["core", "tracks"])
        )
        board_tiers = (
            ["security"]
            if security_only
            else (["core", "security"] if has_security else ["core"])
        )

    if area:
        gupy_tiers = ["internship", "core"] if only_internships else ["core"]
        board_tiers = ["internship"] if only_internships else ["core"]
        if not only_internships and "internship" in resolved_levels:
            gupy_tiers.append("internship")
            board_tiers.append("internship")

    gupy_cfg: dict[str, Any] = {
        "enabled": True,
        "max_pages": 3 if only_internships else 2,
        "query_tiers": gupy_tiers,
        "languages": ["pt", "en"] if has_security else ["pt"],
    }
    if only_internships or "internship" in resolved_levels:
        gupy_cfg["type_sweeps"] = ["vacancy_type_internship"]

    has_jobspy = importlib.util.find_spec("jobspy") is not None
    default_disabled = {
        str(s).strip().lower()
        for s in (pack.get("default_disabled_sources") or [])
        if str(s).strip()
    }
    loc_string = f"{city.strip()}, {uf.upper()}" if city.strip() and uf else city.strip()
    search_cfg: dict[str, Any] = {
        "max_days": 30,
        "min_score": 30 if only_internships else 35,
        "exclude_senior": only_internships and "senior" not in resolved_levels,
        "exclude_management": True,
        "exclude_internships": exclude_internships,
        "only_internships": only_internships,
        "preferred_modalities": norm_modalities,
        "preferred_contracts": norm_contracts,
        "location_priority": {
            "region_label": region_label,
            "region_cities": [c for c in region_cities if c],
            "state_code": uf,
            "state_name": state_name_display,
            "state_label": f"{state_name_display} (outras cidades)",
            "state_cities": [],
            "scores": {
                "region": 20,
                "remote": 20,
                "state": 15,
                "country": 8,
                "unknown": 5,
                "international": 3,
            },
        },
    }
    if extra_exclusions:
        base_exclusions = list((pack.get("search") or {}).get("exclude_title_terms") or [])
        search_cfg["exclude_title_terms"] = list(dict.fromkeys(base_exclusions + extra_exclusions))

    config: dict[str, Any] = {
        "schema_version": CONFIG_SCHEMA_VERSION,
        "pack": pack_name,
        "profile": {
            "id": _slug(display_name),
            "display_name": display_name.strip() or "Candidato(a)",
            "language": "pt-BR",
            "target_levels": resolved_levels,
            "selected_tracks": selected_tracks,
            "affirmative_groups": list(affirmative_groups or []),
        },
        "target_roles": target_roles,
        "search": search_cfg,
        "sources": {
            "gupy": gupy_cfg,
            "solides": {
                "enabled": True,
                "max_pages": 2,
                "query_tiers": board_tiers,
                "languages": ["pt"],
            },
            "quickin": {"enabled": False, "max_age_days": 30},
            "indeed": {
                "enabled": has_jobspy,
                "query_tiers": board_tiers,
                "group_size": 3,
                "locations": [loc_string, ""] if loc_string else [""],
                "posted_within_days": 14 if only_internships else 7,
                "results_wanted": 50,
            },
            "glassdoor": {
                "enabled": has_jobspy and not only_internships,
                "query_tiers": board_tiers,
                "group_size": 3,
                "locations": [loc_string] if loc_string else [""],
                "posted_within_days": 7,
                "results_wanted": 50,
            },
            "catho": {
                "enabled": True,
                "max_pages": 2,
                "query_tiers": board_tiers,
                "languages": ["pt"],
            },
            "linkedin_public": {
                "enabled": True,
                "query_tiers": board_tiers,
                "group_size": _LINKEDIN_GROUP_SIZES.get(area or "", 3),
                "locations": [loc_string] if loc_string else [],
                "posted_within_days": 14 if only_internships else 7,
                "max_pages": 2,
            },
            "programathor": {"enabled": "programathor" not in default_disabled, "max_pages": 2},
            "trampos": {"enabled": False, "max_pages": 2},
            "meuhome": {"enabled": "meuhome" not in default_disabled},
            "linkedin_posts": {"enabled": False, "provider": "auto"},
        },
        "server": {"port": port, "allow_lan": False},
    }
    if area:
        config["profile"]["selected_area"] = area
        config["profile"]["selected_specialty"] = specialty or ""
    for src_name in default_disabled:
        if src_name in config["sources"] and isinstance(config["sources"][src_name], dict):
            config["sources"][src_name]["enabled"] = False

    profile: dict[str, Any] = {
        "candidate": {
            "skills": matched_skills,
            "skill_bridges": {},
            "enterprise_gaps": {},
            "semantic_role_concepts": list((cv_match or {}).get("concepts", {}).keys()),
        },
        "concepts": dict((cv_match or {}).get("concepts") or {}),
    }
    return config, profile


# Design has the most search terms. Three per search meant 15 minutes, mostly waiting for blocks.
_LINKEDIN_GROUP_SIZES = {"design": 5}

# What the form decides. Everything else in config.yml may have been written by hand.
_FORM_PROFILE = frozenset({"selected_area", "selected_specialty"})
_FORM_SEARCH = frozenset({
    "exclude_internships", "only_internships", "preferred_modalities", "preferred_contracts", "exclude_title_terms",
    "location_priority",
})
_FORM_SOURCES = frozenset({"query_tiers", "languages", "type_sweeps"})
# Suggested values that differ between internship-only searches and the others.
_MODE_DEFAULTS = {"min_score": (30, 35), "posted_within_days": (7, 14), "max_pages": (2, 3)}


def keep_manual_settings(config: dict[str, Any], previous: dict[str, Any], *, sources_chosen: bool = True) -> None:
    """Carry settings that the form does not show from ``previous`` into the new ``config``."""

    def section(data: dict[str, Any], key: str) -> dict[str, Any]:
        value = data.get(key)
        return value if isinstance(value, dict) else {}

    for key, value in previous.items():
        config.setdefault(key, value)
    for key, value in section(previous, "profile").items():
        if key not in _FORM_PROFILE:
            config["profile"].setdefault(key, value)

    old, new = section(previous, "search"), config["search"]
    same_mode = bool(old.get("only_internships")) == bool(new.get("only_internships"))

    def manual(key: str, value: Any) -> bool:
        return same_mode or key not in _MODE_DEFAULTS or value not in _MODE_DEFAULTS[key]

    for key, value in old.items():
        if key == "exclude_senior":
            if value and not old.get("only_internships") and "senior" not in config["profile"]["target_levels"]:
                new[key] = value
        elif key not in _FORM_SEARCH and manual(key, value):
            new[key] = value

    old_place, new_place = section(old, "location_priority"), new["location_priority"]
    same_state = old_place.get("state_code") == new_place["state_code"]
    same_city = same_state and (old_place.get("region_cities") or [])[:1] == new_place["region_cities"][:1]
    if section(old_place, "scores"):
        new_place["scores"] = {**new_place["scores"], **old_place["scores"]}
    if same_state and old_place.get("state_cities"):
        new_place["state_cities"] = old_place["state_cities"]

    same_area = section(previous, "profile").get("selected_area") == config["profile"].get("selected_area")
    for name, options in section(previous, "sources").items():
        if name not in config["sources"]:
            config["sources"][name] = options
        elif isinstance(options, dict):
            for key, value in options.items():
                if key in _FORM_SOURCES or (key == "enabled" and sources_chosen) or (key == "locations" and not same_city):
                    continue
                if key == "group_size" and not same_area and value in (3, *_LINKEDIN_GROUP_SIZES.values()):
                    continue  # The suggestion of the previous area.
                if manual(key, value):
                    config["sources"][name][key] = value


def run_init(
    data_dir: Path,
    *,
    pack_name: str = "tech-br",
    cv_path: Path | None = None,
    display_name: str | None = None,
    level: str | None = None,
    city: str | None = None,
    state_code: str | None = None,
    tracks: list[str] | None = None,
    area: str | None = None,
    specialty: str | None = None,
    non_interactive: bool = False,
    packs_dir: Path | None = None,
) -> dict[str, Any]:
    """Run hybrid onboarding and write validated files under ``data_dir``."""
    pack = load_pack(pack_name, packs_dir=packs_dir)
    available_areas = areas_for_pack(pack)
    if not non_interactive and available_areas:
        suggested_area, _ = infer_selection(pack, tracks or _default_tracks_for_pack(pack))
        options = ", ".join(f'{a["key"]} ({a["label"]})' for a in available_areas)
        area = area or _prompt(f"Sua área: {options}", suggested_area or available_areas[0]["key"])
        chosen_area, _ = resolve_selection(pack, area)
        options = ", ".join(f'{s["key"]} ({s["label"]})' for s in chosen_area["specialties"])
        specialty = specialty or _prompt(f"Especialidade que mais interessa, mesmo sem experiência: {options}; Enter para todas", optional=True)
    if area or specialty:
        resolve_selection(pack, area or "", specialty or "")
    cv_match: dict[str, Any] | None = None

    if cv_path is not None:
        cv_text = extract_cv_text(cv_path)
        cv_match = match_cv_against_pack(cv_text, pack)
        print(
            f"CV lido: {len(cv_match['skills'])} competências reconhecidas, "
            f"trilhas sugeridas: {', '.join(cv_match['detected_tracks']) or 'nenhuma'}."
        )

    if non_interactive:
        final_name = display_name or "Candidato(a)"
        final_level = level or (cv_match or {}).get("detected_level") or "junior"
        final_target_levels: list[str] | None = None
        final_modalities: list[str] = []
        final_contracts: list[str] = []
        final_city = city or "São Paulo"
        final_state = state_code or "SP"
        final_tracks = tracks or (cv_match or {}).get("detected_tracks") or _default_tracks_for_pack(pack)
        metro_cities: list[str] = []
        extra_exclusions: list[str] = []
        affirmative_groups: list[str] = []
    else:
        print("\n=== VagaXcore: Configuração Inicial (100% local em data/) ===")
        print("Dica: pressione Enter para aceitar o valor entre [colchetes] ou pular campos opcionais.\n")
        final_name = display_name or _prompt("Seu nome ou apelido", "Candidato(a)")
        default_level = level or (cv_match or {}).get("detected_level") or "junior"
        levels_raw = _prompt(
            "Níveis alvo (estagio, trainee, junior, pleno, senior; separados por vírgula)",
            default_level,
        )
        level_parts = [p.strip() for p in levels_raw.split(",") if p.strip()]
        if len(level_parts) > 1:
            final_level = level_parts[0]
            final_target_levels = level_parts
        else:
            final_level = level_parts[0] if level_parts else default_level
            final_target_levels = None
        mod_raw = _prompt(
            "Modalidade preferida (remoto, hibrido, presencial; vírgula ou Enter para tanto faz)",
            optional=True,
        )
        final_modalities = [m.strip() for m in mod_raw.split(",") if m.strip()]
        contract_raw = _prompt(
            "Tipo de contrato (estagio, trainee, clt, pj; vírgula ou Enter para tanto faz)",
            optional=True,
        )
        final_contracts = [c.strip() for c in contract_raw.split(",") if c.strip()]
        final_city = city or _prompt("Sua cidade principal", "São Paulo")
        final_state = state_code or _prompt("Sigla do estado (UF)", "SP")
        metro_raw = _prompt("Outras cidades onde você aceitaria trabalhar presencial/híbrido (separadas por vírgula)", optional=True)
        metro_cities = [c.strip() for c in metro_raw.split(",") if c.strip()]
        pack_track_keys = [
            str(t.get("key") or "") for t in (pack.get("tracks") or []) if isinstance(t, dict) and t.get("key")
        ]
        default_tracks = ",".join(tracks or (cv_match or {}).get("detected_tracks") or _default_tracks_for_pack(pack))
        tracks_hint = ",".join(pack_track_keys) or default_tracks
        tracks_raw = default_tracks if area else _prompt(f"Trilhas da área (ex: {tracks_hint})", default_tracks)
        final_tracks = _normalize_tracks([t.strip() for t in tracks_raw.split(",") if t.strip()])
        excl_raw = _prompt("Palavras para ignorar no título (ex: suporte, comercial, vendas; separadas por vírgula)", optional=True)
        extra_exclusions = [e.strip() for e in excl_raw.split(",") if e.strip()]
        aff_raw = _prompt("Destacar vagas afirmativas de algum grupo? (ex: mulheres, pcd, negros, lgbtqia+, 50+)", optional=True)
        affirmative_groups = [a.strip() for a in aff_raw.split(",") if a.strip()]

    config, profile = build_initial_files(
        pack_name=pack_name,
        pack=pack,
        display_name=final_name,
        level=final_level,
        target_levels=final_target_levels,
        preferred_modalities=final_modalities,
        preferred_contracts=final_contracts,
        city=final_city,
        state_code=final_state,
        metro_cities=metro_cities,
        tracks=final_tracks,
        area=area,
        specialty=specialty,
        extra_exclusions=extra_exclusions,
        affirmative_groups=affirmative_groups,
        cv_match=cv_match,
    )

    resolved = Path(data_dir).resolve()
    assembled = assemble_config(config, profile, data_dir=resolved, packs_dir=packs_dir, pack_data=pack)
    errors = validate_config(assembled)
    if errors:
        raise ValueError("Generated config failed validation: " + "; ".join(errors))

    cache_dir = resolved / "cache"
    cache_dir.mkdir(parents=True, exist_ok=True)
    (resolved / "output").mkdir(parents=True, exist_ok=True)

    config_path = resolved / "config.yml"
    profile_path = resolved / "candidate_profile.yml"
    atomic_write_text(config_path, yaml.safe_dump(config, allow_unicode=True, sort_keys=False))
    atomic_write_text(profile_path, yaml.safe_dump(profile, allow_unicode=True, sort_keys=False))

    for cache_file in cache_dir.glob("*.json"):
        if cache_file.name not in {"employer_modality.json", "job_details_cache.json"}:
            cache_file.unlink(missing_ok=True)

    return {
        "data_dir": str(resolved),
        "config_path": str(config_path),
        "profile_path": str(profile_path),
        "skills_count": len(profile["candidate"]["skills"]),
        "target_levels": config["profile"]["target_levels"],
        "only_internships": config["search"]["only_internships"],
    }
