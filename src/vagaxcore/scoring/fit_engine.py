"""Level-parameterized, transparent ATS-aware Fit engine (0-100).

Four explainable dimensions summing to 100 (no inflation bonuses):
  - Requirements  (0-45): share of recognized technical terms covered by CV evidence
  - Area / Track  (0-20): whether the role title/body matches target roles
  - Location      (0-20): parameterized geographic priority via ``location_tiers``
  - Seniority     (0-15): inverted automatically in internship mode vs junior/mid modes

Important positioning: this score is transparent, local, ATS-aware triage to
help candidates prioritize reading; NEVER a simulator of proprietary ATS engines.
"""
from __future__ import annotations

import re
import unicodedata
from collections.abc import Callable
from typing import Any

from vagaxcore.core import location_tiers
from vagaxcore.core.areas import active_area, area_evidence, specialty_matches, title_evidence
from vagaxcore.scoring.optional_terms import split_requirements
from vagaxcore.scoring.scorer import detect_seniority, normalize_gendered_roles

REQUIREMENTS_MAX = 45
AREA_MAX = 20
LOCATION_MAX = 20
LEVEL_MAX = 15

AREA_BODY_ONLY = 5
AREA_OTHER_SPECIALTY = 10
OFF_TITLE_NO_SPECIFIC_POINTS = 10
PRIOR_TERMS = 2
FEW_TERMS = 6
OPTIONAL_WEIGHT = 0.5  # What the posting calls a plus counts half of a requirement.
RECOMMENDED_MIN = 75

# Points and caps per detected seniority level, for each candidate mode.
SENIORITY_PROFILES: dict[str, dict[str, tuple[int, int | None, str]]] = {
    "junior": {
        "junior": (15, None, "Júnior ou trainee: nível alinhado com o seu objetivo."),
        "mid": (10, None, "Pleno: um nível acima; confira se os requisitos cabem na sua experiência."),
        "unspecified": (7, None, "O título não especifica o nível; confira escopo e requisitos."),
        "misleading_junior": (5, None, "Anuncia júnior, mas pede experiência acima desse nível."),
        "senior": (4, 60, "Sênior: acima do seu nível alvo atual."),
        "internship": (3, 55, "Estágio: abaixo do nível alvo formado/júnior."),
        "specialist": (1, 60, "Especialista, coordenação ou liderança: acima do seu nível alvo."),
    },
    "internship": {
        "internship": (15, None, "Estágio: exatamente o nível que você busca."),
        "junior": (6, 60, "Cargo júnior ou trainee: acima de estágio; confira se aceita estudante."),
        "unspecified": (5, None, "Nível não especificado no título; confirme se é estágio."),
        "misleading_junior": (3, 50, "Pede experiência elevada para quem busca estágio."),
        "mid": (2, 45, "Nível pleno: fora do alvo de estágio."),
        "senior": (1, 40, "Nível sênior: muito acima do alvo de estágio."),
        "specialist": (1, 40, "Especialista ou liderança: fora do alvo de estágio."),
    },
    "mid": {
        "mid": (15, None, "Pleno: nível alinhado com o seu objetivo."),
        "misleading_junior": (11, None, "Título júnior com escopo mais exigente; pode aderir a pleno."),
        "junior": (10, None, "Júnior: abaixo do nível pleno; avalie remuneração e escopo."),
        "senior": (10, None, "Sênior: um nível acima; revise os requisitos obrigatórios."),
        "unspecified": (9, None, "O título não especifica o nível; confira escopo e requisitos."),
        "specialist": (5, 65, "Especialista ou liderança: acima do nível pleno."),
        "internship": (2, 45, "Estágio: fora do nível alvo pleno."),
    },
    "senior": {
        "senior": (15, None, "Sênior: nível alinhado com o seu objetivo."),
        "specialist": (13, None, "Especialista ou liderança técnica: próximo do seu nível alvo."),
        "mid": (10, None, "Pleno: um nível abaixo do alvo sênior; avalie escopo e remuneração."),
        "unspecified": (9, None, "O título não especifica o nível; confira escopo e requisitos."),
        "misleading_junior": (8, None, "Título júnior com escopo mais exigente; confira o nível real."),
        "junior": (4, 60, "Júnior: abaixo do nível alvo sênior."),
        "internship": (2, 45, "Estágio: fora do nível alvo sênior."),
    },
}

DEFAULT_GENERIC_HIGHLIGHT_TERMS = frozenset({
    "excel",
    "pacote office",
    "word",
    "powerpoint",
    "comunicacao",
    "trabalho em equipe",
    "ingles",
    "gestao de projetos",
    "relatorios",
    "documentacao",
})


def _norm(value: object) -> str:
    text = unicodedata.normalize("NFKD", str(value or "")).encode("ascii", "ignore").decode("ascii")
    return " ".join(text.lower().split())


def _in_text(term: str, text: str) -> bool:
    folded = _norm(term)
    return bool(folded) and re.search(rf"(?<![a-z0-9]){re.escape(folded)}(?![a-z0-9])", text) is not None


def resolve_seniority_mode(config: dict[str, Any]) -> str:
    """Resolve ``internship``, ``junior``, ``mid``, or ``senior`` mode from config."""
    search = config.get("search") or {}
    if search.get("only_internships"):
        return "internship"
    levels = {
        _norm(level)
        for level in (config.get("profile") or {}).get("target_levels") or []
    }
    if levels and levels == {"internship"}:
        return "internship"
    if "senior" in levels and not (levels & {"junior", "trainee", "mid", "internship"}):
        return "senior"
    if "mid" in levels and "junior" not in levels and "trainee" not in levels:
        return "mid"
    return "junior"


def role_title(job: dict[str, Any], config: dict[str, Any] | None = None) -> str:
    """Strip parenthetical employer names appended by reposter boards."""
    title = str(job.get("title") or "")
    stripped = re.sub(r"\(\s*empresa\b[^()]*\)", " ", title, flags=re.IGNORECASE)
    reposters = {_norm(r) for r in ((config or {}).get("search") or {}).get("reposters") or []}
    if _norm(job.get("company")) in reposters:
        stripped = re.sub(r"\([^()]*\)\s*$", " ", stripped)
    return stripped.strip() or title


def covered_terms(
    job: dict[str, Any],
    highlights: list[str],
    canon: dict[str, str],
    in_text: Callable[[str, str], bool] = _in_text,
) -> list[str]:
    """Candidate terms found in the job text, deduplicated by synonym group."""
    text = _norm(f"{job.get('title', '')} {job.get('description', '')}")
    seen: set[str] = set()
    found: list[str] = []
    aliases_by_group: dict[str, list[str]] = {}
    for alias, canonical in canon.items():
        aliases_by_group.setdefault(_norm(canonical), []).append(alias)

    for term in sorted(highlights, key=len, reverse=True):
        normalized = _norm(term)
        group = _norm(canon.get(normalized, normalized))
        aliases = aliases_by_group.get(group, [])
        if group in seen or not any(in_text(alias, text) for alias in (term, *aliases)):
            continue
        longer = [_norm(other) for other in found if _in_text(term, _norm(other))]
        if longer:
            # "React Native" alone does not prove React, but "React e React Native" names both.
            rest = text
            for other in longer:
                rest = rest.replace(other, " ")
            if not any(in_text(alias, rest) for alias in (term, *aliases)):
                continue
        seen.add(group)
        found.append(term)
    return found


def unique_gaps(gaps: list[str], canon: dict[str, str]) -> list[str]:
    """Keep one representative gap per synonym group."""
    seen: set[str] = set()
    result: list[str] = []
    for gap in gaps:
        group = _norm(canon.get(_norm(gap), gap))
        if group not in seen:
            seen.add(group)
            result.append(gap)
    return result


def optional_terms(job: dict[str, Any], terms: list[str], canon: dict[str, str]) -> list[str]:
    """Terms the posting names only as a plus, never in the title or among the requirements."""
    needed, extra = split_requirements(str(job.get("description") or ""))
    extra = _norm(extra)
    if not extra:
        return []
    needed = _norm(f"{job.get('title', '')} {needed}")
    aliases_by_group: dict[str, set[str]] = {}
    for alias, canonical in canon.items():
        aliases_by_group.setdefault(_norm(canonical), set()).add(alias)
    found = []
    for term in terms:
        names = {term} | aliases_by_group.get(_norm(canon.get(_norm(term), term)), set())
        if any(_in_text(name, extra) for name in names) and not any(_in_text(name, needed) for name in names):
            found.append(term)
    return found


def requirements_part(covered: list[str], gaps: list[str], optional: list[str] | None = None) -> tuple[int, str]:
    """Compute the 0-45 requirements score with smoothing for short postings."""
    total = len(covered) + len(gaps)
    if not total:
        return REQUIREMENTS_MAX // 2, (
            "A vaga não cita termos técnicos reconhecidos no perfil/pack. "
            "Nota neutra (metade): leia a descrição para decidir."
        )
    extra = {_norm(term) for term in optional or []}

    def weight(terms: list[str]) -> float:
        return sum(OPTIONAL_WEIGHT if _norm(term) in extra else 1 for term in terms)

    prior = PRIOR_TERMS * max(0, FEW_TERMS - total) / FEW_TERMS
    points = round(REQUIREMENTS_MAX * (weight(covered) + prior / 2) / (weight(covered) + weight(gaps) + prior))
    noun = "termo" if total == 1 else "termos"
    lines = [
        f"O sistema identificou {total} {noun} no anúncio e encontrou evidência "
        f"para {len(covered)} no seu perfil."
    ]
    for text, terms in (("Evidência no perfil", covered), ("Sem evidência registrada no perfil", gaps)):
        main = [term for term in terms if _norm(term) not in extra]
        if main:
            lines.append(f"{text}: {', '.join(main)}.")
    for text, terms in (("com evidência", covered), ("sem evidência", gaps)):
        plus = [term for term in terms if _norm(term) in extra]
        if plus:
            lines.append(f"Diferenciais {text}: {', '.join(plus)}.")
    if any(_norm(term) in extra for term in [*covered, *gaps]):
        lines.append("O que o anúncio trata como diferencial vale metade de um requisito.")
    if total < FEW_TERMS:
        lines.append(
            "Com poucos termos reconhecidos, a nota fica mais próxima do meio. "
            "Leia a descrição completa antes de decidir."
        )
    return points, "\n".join(lines)


def area_part(job: dict[str, Any], config: dict[str, Any], evidence_terms: list[str]) -> tuple[int, str]:
    """Compute the 0-20 area/track score."""
    area = active_area(config)
    if area:
        evidence = area_evidence(job, area)
        if not evidence:
            return 0, f'A vaga não mostra evidência da área {area["label"]}.'
        if not title_evidence(job, area):
            return AREA_BODY_ONLY, (
                f'O título não indica a área {area["label"]}, mas o texto cita '
                f'"{evidence[0]}" e "{evidence[1]}". Confira se o escopo real é da sua área.'
            )
        preference = (config.get("profile") or {}).get("selected_specialty")
        specialty = next((s for s in area.get("specialties", []) if s["key"] == preference), None)
        if not specialty:
            return AREA_MAX, f'Vaga da área {area["label"]}; nenhuma especialidade foi priorizada.'
        if specialty["key"] in specialty_matches(job, area):
            return AREA_MAX, f'A vaga é da especialidade que mais interessa a você: {specialty["label"]}.'
        return AREA_OTHER_SPECIALTY, (
            f'Vaga da área {area["label"]}, sem correspondência clara com a especialidade que mais interessa a você: '
            f'{specialty["label"]}. Continua na busca, com {AREA_OTHER_SPECIALTY} de {AREA_MAX} pontos de área.'
        )
    title = normalize_gendered_roles(role_title(job, config))
    hits = [
        role
        for role in config.get("target_roles", [])
        if _in_text(normalize_gendered_roles(role), title)
    ]
    if hits:
        return AREA_MAX, f'O título corresponde a um cargo-alvo (contém "{hits[0]}").'
    if evidence_terms:
        return AREA_BODY_ONLY, (
            "O título não menciona diretamente um cargo-alvo, mas o texto cita "
            f'"{evidence_terms[0]}". Confira se o escopo real é da sua trilha.'
        )
    return 0, "Nem o título nem o texto mostram aderência clara aos seus cargos-alvo."


def location_part(job: dict[str, Any], config: dict[str, Any]) -> tuple[int, str]:
    """Compute the 0-20 location score using parameterized tiers."""
    priority = (config.get("search") or {}).get("location_priority") or {}
    tier, points = location_tiers.classify(job, priority)
    descriptions = location_tiers.tier_descriptions(priority)
    return points, descriptions[tier]


def level_part(
    job: dict[str, Any],
    config: dict[str, Any],
    *,
    seniority_level: str | None = None,
    mismatch_evidence: list[str] | None = None,
) -> tuple[int, int | None, str]:
    """Compute the 0-15 seniority score and optional total Fit cap."""
    mode = resolve_seniority_mode(config)
    if seniority_level is None:
        seniority_level, detected_evidence = detect_seniority(
            str(job.get("title") or ""),
            str(job.get("description") or ""),
        )
        mismatch_evidence = detected_evidence

    points, cap, reason = SENIORITY_PROFILES[mode].get(
        seniority_level,
        SENIORITY_PROFILES[mode]["unspecified"],
    )
    target_levels = {
        _norm(level)
        for level in (config.get("profile") or {}).get("target_levels") or []
    }
    detected_matches_target = (
        (seniority_level == "internship" and "internship" in target_levels)
        or (seniority_level == "junior" and bool(target_levels & {"junior", "trainee"}))
        or (seniority_level == "mid" and "mid" in target_levels)
        or (seniority_level == "senior" and "senior" in target_levels)
    )
    if detected_matches_target and points < LEVEL_MAX:
        points = LEVEL_MAX
        cap = None
        reason = "Nível alinhado com uma das senioridades selecionadas nas suas preferências."

    if seniority_level == "misleading_junior" and mismatch_evidence:
        reason += f" Pontos de atenção: {'; '.join(mismatch_evidence[:3])}."

    penalize_assistant = (config.get("scoring") or {}).get("penalize_assistant_title", mode != "internship")
    if penalize_assistant and mode != "internship" and _in_text("assistente", _norm(job.get("title", ""))):
        points = min(points, 7)
        reason = "Título de assistente: confira se o escopo e a remuneração combinam com seu alvo."

    return points, cap, reason


def fit(
    job: dict[str, Any],
    config: dict[str, Any],
    *,
    highlights: list[str],
    canon: dict[str, str],
    gaps: list[str],
    evidence_terms: list[str],
    seniority_level: str | None = None,
    mismatch_evidence: list[str] | None = None,
    in_text: Callable[[str, str], bool] = _in_text,
) -> dict[str, Any]:
    """Return transparent 0-100 triage Fit breakdown without inflation bonuses."""
    area, area_text = area_part(job, config, evidence_terms)
    covered = covered_terms(job, highlights, canon, in_text)
    gaps_unique = unique_gaps(gaps, canon)
    optional = optional_terms(job, [*covered, *gaps_unique], canon)

    search_cfg = config.get("search") or {}
    selected = active_area(config)
    # Another specialty of the chosen area is still on target; only a silent title is not.
    if area < AREA_MAX and not (selected and title_evidence(job, selected)):
        non_domain = set(DEFAULT_GENERIC_HIGHLIGHT_TERMS)
        non_domain |= {_norm(t) for t in search_cfg.get("generic_highlight_terms") or []}
        non_domain |= {_norm(t) for t in search_cfg.get("generic_body_terms") or []}
        covered = [
            term
            for term in covered
            if _norm(term) not in non_domain and _norm(canon.get(_norm(term), term)) not in non_domain
        ]
        if not covered and not gaps_unique:
            requirements = OFF_TITLE_NO_SPECIFIC_POINTS
            requirements_text = (
                "O título não é de um cargo-alvo e o anúncio cita apenas termos genéricos "
                "ou transversais. Leia a descrição para confirmar se a vaga faz sentido."
            )
        else:
            requirements, requirements_text = requirements_part(covered, gaps_unique, optional)
    else:
        requirements, requirements_text = requirements_part(covered, gaps_unique, optional)

    loc_points, loc_text = location_part(job, config)
    lvl_points, cap, lvl_text = level_part(
        job,
        config,
        seniority_level=seniority_level,
        mismatch_evidence=mismatch_evidence,
    )

    score = requirements + area + loc_points + lvl_points
    if cap is not None and score > cap:
        lvl_text += f" Por isso o Fit fica limitado a {cap} (soma bruta: {score})."
        score = cap

    return {
        "score": score,
        "technical": requirements,
        "technical_detail": requirements_text,
        "role": area,
        "role_detail": area_text,
        "location_score": loc_points,
        "location_detail": loc_text,
        "seniority": lvl_points,
        "seniority_detail": lvl_text,
        "covered_terms": covered,
        "optional_terms": optional,
        "seniority_mode": resolve_seniority_mode(config),
    }
