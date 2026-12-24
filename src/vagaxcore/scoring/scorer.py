"""Profile-neutral scoring engine matching a job posting against candidate evidence.

This module provides deterministic, transparent, ATS-aware triage. It never
claims to simulate proprietary ATS ranking algorithms.
"""
from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass, field
from functools import lru_cache
from typing import Any

from vagaxcore.core import location_tiers
from vagaxcore.core.query_catalog import relevance_groups
from vagaxcore.scoring import semantic

SHORT_TERM_MAX = 4


@dataclass
class ScoreResult:
    total: int
    score_low: int
    score_high: int
    technical: int
    role: int
    location: int
    seniority: int
    matched_keywords: list[str]
    missing_keywords: list[str]
    explanation: list[str]
    flags: list[str]
    technical_detail: str = ""
    role_detail: str = ""
    location_detail: str = ""
    seniority_detail: str = ""
    semantic_score: int = 0
    semantic_matches: list[dict[str, Any]] = field(default_factory=list)
    semantic_detail: str = ""
    seniority_level: str = "unspecified"
    seniority_mismatch_evidence: list[str] = field(default_factory=list)


def _normalize(text: str) -> str:
    return str(text or "").lower()


@lru_cache(maxsize=8192)
def _fold(text: str) -> str:
    """Lowercase and strip accents so 'gestão' and 'gestao' compare equal."""
    folded = unicodedata.normalize("NFKD", str(text)).encode("ascii", "ignore").decode("ascii")
    return " ".join(folded.lower().split())


def synonym_index(config: dict[str, Any]) -> dict[str, tuple[str, ...]]:
    """Map every folded term to all related terms used to judge job relevance."""
    index: dict[str, set[str]] = {}
    for group in relevance_groups(config):
        folded = {_fold(term) for term in group if str(term).strip()}
        for term in folded:
            index.setdefault(term, set()).update(folded)
    return {term: tuple(sorted(variants)) for term, variants in index.items()}


def _has_variant(text: str, variant: str) -> bool:
    """Whole words only: "scala" is not in "escalar", nor "go" in "django"."""
    if variant not in text:
        return False
    # "c++17" and "asp.net" still name the skill: a symbol at the edge is its own boundary.
    start = r"(?<![a-z0-9])" if variant[0].isalnum() else ""
    end = r"(?![a-z0-9])" if variant[-1].isalnum() else ""
    plural = "(?:e?s)?" if len(variant) > SHORT_TERM_MAX and variant[-1].isalpha() else ""
    return re.search(rf"{start}{re.escape(variant)}{plural}{end}", text) is not None


def _contains(
    haystack: str,
    needle: str,
    synonyms: dict[str, tuple[str, ...]] | None = None,
) -> bool:
    """Accent-insensitive match, also true for any synonym of ``needle``."""
    text = _fold(haystack)
    folded_needle = _fold(needle)
    if not folded_needle:
        return False
    variants = (synonyms or {}).get(folded_needle, (folded_needle,))
    return any(_has_variant(text, variant) for variant in variants)


_GENDER_SUFFIX_RE = re.compile(r"(?<=[a-z0-9])\((?:a|o|s|as|os|a/o|o/a)\)")
_FEMININE_ROLE_MAP = {
    "desenvolvedora": "desenvolvedor",
    "programadora": "programador",
    "engenheira": "engenheiro",
    "estagiaria": "estagiario",
    "arquiteta": "arquiteto",
    "consultora": "consultor",
    "coordenadora": "coordenador",
    "diretora": "diretor",
    "administradora": "administrador",
    "pesquisadora": "pesquisador",
    "operadora": "operador",
    "tecnica": "tecnico",
}
_FEMININE_ROLE_RE = re.compile(
    r"\b(" + "|".join(re.escape(term) for term in _FEMININE_ROLE_MAP) + r")\b"
)


def normalize_gendered_roles(text: str) -> str:
    """Fold parenthetical and feminine PT-BR role titles to canonical stems."""
    folded = _GENDER_SUFFIX_RE.sub("", _fold(text))
    folded = _FEMININE_ROLE_RE.sub(lambda m: _FEMININE_ROLE_MAP[m.group(1)], folded)
    return " ".join(folded.split())


def _norm_seniority_title(title: str) -> str:
    text = re.sub(r"\bP\.?L\.?\b(?!\s?[/-]?\s?SQL\b)", "pleno", title, flags=re.IGNORECASE)
    text = re.sub(r"\bS\.?R\.?\b", "senior", text, flags=re.IGNORECASE)
    text = re.sub(r"\bJ\.?R\.?\b", "junior", text, flags=re.IGNORECASE)
    text = re.sub(r"\bIII\b", "senior", text, flags=re.IGNORECASE)
    text = re.sub(r"\bII\b", "pleno", text, flags=re.IGNORECASE)
    text = re.sub(r"(?<=\s)I(?=\s|$)", "junior", text)
    return " ".join(_GENDER_SUFFIX_RE.sub("", _fold(text)).split())


_YEARS = re.compile(r"\b(\d{1,2})\s?\+?\s?(?:anos?|years?)\b")
_YEARS_ASKED = re.compile(r"\b(?:experienc|atuacao|vivencia|minim|requisit|exig|necessari|require|at least)")
_YEARS_OF_SOMETHING_ELSE = re.compile(
    r"\b(?:mercado|empresa|somos|historia|tradicao|fundad|clientes|nossa|nosso|idade|completos|contrato|garantia|"
    r"our|company|founded|we are|we have)"
)
_CLAUSE_END = re.compile(r"[.;!?<>\u2022]")


def _years_asked(description: str) -> list[int]:
    """Years of experience the posting asks for, not the age of the company."""
    years: list[int] = []
    for match in _YEARS.finditer(description):
        before = _CLAUSE_END.split(description[max(0, match.start() - 70) : match.start()])[-1]
        after = _CLAUSE_END.split(description[match.end() : match.end() + 50])[0]
        clause = f"{before} {after}"
        if _YEARS_ASKED.search(clause) and not _YEARS_OF_SOMETHING_ELSE.search(clause):
            years.append(int(match.group(1)))
    return years


def detect_seniority(title: str, description: str = "") -> tuple[str, list[str]]:
    """Detect normalized seniority tier and optional misleading-junior evidence."""
    title_norm = _norm_seniority_title(str(title or ""))
    desc_norm = _fold(str(description or ""))

    def _has_title_term(terms: tuple[str, ...]) -> bool:
        return any(
            re.search(rf"(?<![a-z0-9]){re.escape(term)}(?![a-z0-9])", title_norm)
            for term in terms
        )

    specialist_terms = (
        "especialista",
        "specialist",
        "staff",
        "principal",
        "tech lead",
        "engineering manager",
        "lead",
        "lider",
        "coordenador",
        "coordenadora",
        "gerente",
        "manager",
        "head",
        "architect",
        "arquiteto",
        "arquiteta",
    )
    # Says nothing about the level when the title also names one.
    consultant_terms = ("consultor", "consultora")
    senior_terms = ("senior",)
    mid_terms = ("pleno", "mid-level", "mid level")
    internship_terms = ("estagio", "estagiario", "estagiaria", "intern", "internship")
    junior_terms = ("junior", "trainee", "entry level", "entry-level")

    is_specialist = _has_title_term(specialist_terms)
    is_senior = _has_title_term(senior_terms)
    is_mid = _has_title_term(mid_terms)
    is_internship = _has_title_term(internship_terms)
    is_junior = _has_title_term(junior_terms)
    if is_junior or is_internship:  # "Estágio em Lead Generation"
        is_specialist = False
    elif not (is_senior or is_mid):
        is_specialist = is_specialist or _has_title_term(consultant_terms)

    years_evidence = [f"{years} anos de experiência" for years in _years_asked(desc_norm) if years >= 3]

    demanding_patterns = (
        (r"\blideranca tecnica\b", "liderança técnica"),
        (r"\bliderar\b", "liderar equipe ou iniciativa"),
        (r"\bmentoria\b|\bmentorar\b", "mentoria"),
        (r"\bdefinicao de arquitetura\b", "definição de arquitetura"),
        (r"\barquitetura de solucoes\b", "arquitetura de soluções"),
        (r"\bdecisoes estrategicas\b", "decisões estratégicas"),
        (r"\btech lead\b", "atuação como tech lead"),
    )
    demanding_evidence = [
        label for pattern, label in demanding_patterns if re.search(pattern, desc_norm)
    ]
    mismatch_evidence = years_evidence + demanding_evidence

    if is_specialist:
        return "specialist", mismatch_evidence
    if is_senior:
        return "senior", mismatch_evidence
    if is_mid:
        return "mid", mismatch_evidence
    if is_internship:
        return "internship", mismatch_evidence
    if is_junior and (years_evidence or len(demanding_evidence) >= 2):
        return "misleading_junior", mismatch_evidence
    if is_junior:
        return "junior", mismatch_evidence
    return "unspecified", mismatch_evidence


def _score_bridges(
    full_text: str,
    config: dict[str, Any],
    synonyms: dict[str, tuple[str, ...]] | None = None,
) -> tuple[int, int, list[str], list[str]]:
    """Compute transferable-skill bridge points and enterprise-gap flags."""
    partial_pts = 0.0
    full_pts = 0
    bridge_explanations: list[str] = []
    enterprise_flags: list[str] = []

    candidate = config.get("candidate", {})
    candidate_skills = {str(skill).lower() for skill in candidate.get("skills", [])}
    bridges = candidate.get("skill_bridges", {})

    for candidate_skill, targets in bridges.items():
        skill_key = str(candidate_skill).lower()
        if skill_key not in candidate_skills:
            continue
        for target in targets:
            if isinstance(target, dict):
                job_kw = str(target.get("target", "")).lower()
                confidence = float(target.get("confidence", 0))
            else:
                job_kw, confidence = str(target[0]).lower(), float(target[1])
            if job_kw and _contains(full_text, job_kw, synonyms):
                pts = 1.0 if confidence >= 0.8 else (0.6 if confidence >= 0.5 else 0.3)
                partial_pts += pts
                full_pts += 1
                bridge_explanations.append(
                    f"{skill_key} -> {job_kw} ({int(confidence * 100)}% transferível)"
                )

    for tool, reason in (candidate.get("enterprise_gaps") or {}).items():
        if _contains(full_text, str(tool), synonyms):
            enterprise_flags.append(f"{tool}: {reason}")

    return (
        min(8, round(partial_pts)),
        min(12, full_pts),
        bridge_explanations,
        enterprise_flags,
    )


def score_recommendation(score: int) -> tuple[str, str]:
    """Return the visual band and next action for a job score."""
    if score >= 75:
        return "high", "Forte compatibilidade na triagem: candidatura recomendada."
    if score >= 60:
        return "medium", "Boa compatibilidade na triagem. Revise requisitos e adapte o CV."
    if score >= 45:
        return "low", "Compatibilidade parcial. Revise gaps antes de decidir."
    return "poor", "Baixa compatibilidade. Confirme antes de prosseguir."


def _detect_primary_category(title: str, config: dict[str, Any]) -> tuple[str | None, list[str]]:
    """Detect which keyword category best matches the job title."""
    folded_title = _fold(title)
    signals: dict[str, list[str]] = config.get("category_signals") or {}

    best_cat: str | None = None
    best_hits = 0
    for cat, keys in signals.items():
        hits = sum(1 for key in keys if _fold(key) in folded_title)
        if hits > best_hits:
            best_hits = hits
            best_cat = cat

    if not best_cat:
        return None, []

    kws = list(dict.fromkeys(str(kw).lower() for kw in config.get("keywords", {}).get(best_cat, [])))
    return best_cat, kws


def _get_critical_missing(
    title: str,
    missing: list[str],
    config: dict[str, Any],
    full_text: str = "",
) -> list[str]:
    """Return job-required keywords without evidence in the candidate profile."""
    critical: list[str] = []
    _, priority = _detect_primary_category(title, config)
    candidate_skills = [
        _normalize(skill)
        for skill in config.get("candidate", {}).get("skills", [])
        if str(skill).strip()
    ]
    synonyms = synonym_index(config)
    required = [kw for kw in priority if _contains(full_text, kw, synonyms)] if full_text else []
    for kw in required:
        if not any(_has_variant(skill, kw) or _has_variant(kw, skill) for skill in candidate_skills):
            critical.append(kw)
    return critical


_DEFAULT_SENIORITY_POINTS = {
    "junior": 15,
    "internship": 12,
    "mid": 10,
    "unspecified": 7,
    "misleading_junior": 5,
    "senior": 4,
    "specialist": 1,
}


def score_job(job: dict[str, Any], config: dict[str, Any]) -> ScoreResult:
    """Score a job posting against the candidate profile."""
    title = _normalize(job.get("title", ""))
    description = _normalize(job.get("description", ""))
    location = _normalize(job.get("location", ""))
    modality = _normalize(job.get("modality", ""))
    full_text = f"{title} {description} {location} {modality}"
    synonyms = synonym_index(config)

    def has(text: str, term: str) -> bool:
        return _contains(text, term, synonyms)

    semantic_matches = semantic.infer_matches(full_text, profile=config.get("_candidate_profile"))
    semantic_match_data = [
        {
            "concept": match.concept,
            "matched_alias": match.matched_alias,
            "source": match.source,
            "evidence": match.evidence,
            "confidence": match.confidence,
        }
        for match in semantic_matches
    ]
    semantic_score = min(20, round(sum(match.confidence for match in semantic_matches) * 10))
    semantic_technical_credit = min(
        15, round(sum(match.confidence for match in semantic_matches) * 15)
    )
    semantic_detail = "\n".join(
        f"{match.concept}: '{match.matched_alias}' <-> {match.source} "
        f"({round(match.confidence * 100)}% confiança): {match.evidence}"
        for match in semantic_matches
    ) or "Nenhuma evidência semântica específica encontrada."

    # Technical match (0-40)
    candidate_skills = [
        _normalize(skill)
        for skill in config.get("candidate", {}).get("skills", [])
        if str(skill).strip()
    ]
    all_keywords = list(dict.fromkeys(candidate_skills))

    def is_confirmed_keyword(keyword: str) -> bool:
        norm_kw = _normalize(keyword)
        return any(_has_variant(skill, norm_kw) or _has_variant(norm_kw, skill) for skill in candidate_skills)

    matched = [kw for kw in all_keywords if has(full_text, kw)]
    missing = [kw for kw in all_keywords if not has(full_text, kw)]

    primary_cat, primary_kws = _detect_primary_category(title, config)
    confirmed_primary = [kw for kw in primary_kws if is_confirmed_keyword(kw)]
    if confirmed_primary:
        matched_primary = [kw for kw in confirmed_primary if has(full_text, kw)]
        ratio = len(matched_primary) / len(confirmed_primary)
        primary_score = round((ratio ** 0.5) * 35)
        secondary_kws = [kw for kw in all_keywords if kw not in confirmed_primary]
        matched_secondary = [kw for kw in secondary_kws if has(full_text, kw)]
        secondary_score = min(5, len(matched_secondary))
        base_tech = primary_score + secondary_score
    else:
        matched_all = [kw for kw in all_keywords if has(full_text, kw)]
        base_tech = round((len(matched_all) ** 0.5) * 8)

    bridge_partial, bridge_full, bridge_explanations, enterprise_flags = _score_bridges(
        full_text, config, synonyms
    )

    tech_score = min(40, base_tech + bridge_partial + semantic_technical_credit)
    tech_high = min(40, base_tech + bridge_full + semantic_technical_credit)

    # Role match (0-25)
    target_roles = [str(r).lower() for r in config.get("target_roles", [])]
    normalized_title = normalize_gendered_roles(title)
    role_hits_list = [
        r
        for r in target_roles
        if has(normalized_title, normalize_gendered_roles(r)) or has(title, r)
    ]
    role_score = min(25, len(role_hits_list) * 10)
    semantic_role_concepts = set(
        config.get("candidate", {}).get("semantic_role_concepts", [])
        or (config.get("_candidate_profile") or {}).get("concepts", {})
    )
    if not role_hits_list and any(match.concept in semantic_role_concepts for match in semantic_matches):
        role_score = 10

    # Location match (0-20)
    search_cfg = config.get("search") or {}
    location_priority = search_cfg.get("location_priority")
    local_cities = [
        str(c).lower() for c in (search_cfg.get("local_cities") or search_cfg.get("hybrid_cities") or [])
    ]
    is_remote = any(m in full_text for m in ("remoto", "remote", "home office", "100% remoto"))
    is_hybrid = any(m in full_text for m in ("híbrido", "hybrid", "hibrido"))
    is_local = any(c in full_text for c in local_cities)

    if location_priority:
        tier, loc_score = location_tiers.classify(job, location_priority)
        labels = location_tiers.tier_labels(location_priority)
        loc_reason = f"{labels[tier]} -> {loc_score}/20."
        loc_detail = f"{labels[tier]} -> {loc_score}/20"
    elif is_remote:
        loc_score = 20
        loc_reason = "Vaga remota, sem restrição geográfica."
        loc_detail = "Remoto/Home office detectado -> 20/20"
    elif is_hybrid and is_local:
        loc_score = 15
        loc_reason = "Híbrida na sua cidade/região (compatível)."
        loc_detail = "Híbrido na região configurada -> 15/20"
    elif is_hybrid:
        loc_score = 5
        loc_reason = "Híbrida fora da sua cidade configurada. Verifique o local."
        loc_detail = "Híbrido fora da região configurada -> 5/20"
    else:
        loc_score = 0
        loc_reason = "Presencial ou localização não identificada. Verifique o anúncio."
        loc_detail = "Modalidade não identificada ou presencial -> 0/20"

    # Seniority match (0-15)
    seniority_level, mismatch_evidence = detect_seniority(title, description)
    sen_score = _DEFAULT_SENIORITY_POINTS[seniority_level]

    non_tech = role_score + loc_score + sen_score
    score_low = min(100, base_tech + semantic_technical_credit + non_tech)
    total = min(100, tech_score + non_tech)
    score_high = min(100, tech_high + non_tech)
    score_low = min(score_low, total)
    score_high = max(score_high, total)

    explanation: list[str] = []
    flags: list[str] = []
    if matched:
        top_matched = matched[:8]
        extra = f" (+{len(matched) - 8} mais)" if len(matched) > 8 else ""
        explanation.append(f"Palavras-chave diretas: {', '.join(top_matched)}{extra}")
    if bridge_explanations:
        top_bridges = bridge_explanations[:3]
        extra = f" (+{len(bridge_explanations) - 3} mais)" if len(bridge_explanations) > 3 else ""
        explanation.append(f"Experiência transferível: {'; '.join(top_bridges)}{extra}")

    critical_missing = _get_critical_missing(title, missing, config, full_text)
    bridged_kws = {
        str(t.get("target", "")).lower()
        for targets in config.get("candidate", {}).get("skill_bridges", {}).values()
        for t in targets
        if isinstance(t, dict)
    }
    real_gaps = [kw for kw in critical_missing if kw not in bridged_kws]
    if real_gaps:
        explanation.append(f"Gaps reais (sem bridge): {', '.join(real_gaps[:5])}")
    explanation.append(loc_reason)

    for ef in enterprise_flags[:2]:
        flags.append(f"Stack proprietária: {ef}")
    if len(enterprise_flags) > 2:
        flags.append(f"+ {len(enterprise_flags) - 2} outras ferramentas proprietárias.")

    _, recommendation = score_recommendation(total)
    flags.append(recommendation)

    cat_label = (config.get("category_labels") or {}).get(primary_cat or "", "Geral")
    tech_detail = (
        f"Categoria detectada: {cat_label}\n"
        f"Competências confirmadas encontradas: {len(matched)}\n"
        f"Total técnico: {tech_score}/40"
    )
    role_detail = (
        f"Termos encontrados no título ({len(role_hits_list)}): {', '.join(role_hits_list)}"
        if role_hits_list
        else "Nenhum termo-alvo de cargo encontrado no título."
    )
    sen_detail = f"Nível detectado: {seniority_level} -> {sen_score}/15"
    if seniority_level == "misleading_junior" and mismatch_evidence:
        sen_detail += f" ({'; '.join(mismatch_evidence)})"

    return ScoreResult(
        total=total,
        score_low=score_low,
        score_high=score_high,
        technical=tech_score,
        role=role_score,
        location=loc_score,
        seniority=sen_score,
        matched_keywords=matched,
        missing_keywords=missing,
        explanation=explanation,
        flags=flags,
        technical_detail=tech_detail,
        role_detail=role_detail,
        location_detail=loc_detail,
        seniority_detail=sen_detail,
        semantic_score=semantic_score,
        semantic_matches=semantic_match_data,
        semantic_detail=semantic_detail,
        seniority_level=seniority_level,
        seniority_mismatch_evidence=mismatch_evidence,
    )
