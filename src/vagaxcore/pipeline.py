"""Decoupled VagaXcore pipeline: collect, deduplicate, filter, enrich, score, and render."""
from __future__ import annotations

import html as html_lib
import json
import re
import unicodedata
from collections import Counter
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any
from urllib.parse import parse_qsl, quote, urlsplit

from jinja2 import Environment, FileSystemLoader

from vagaxcore.core import freshness, location_tiers, plugins, posting_guard, schemas, source_health
from vagaxcore.core.applications import ApplicationStore
from vagaxcore.core.areas import active_area, area_evidence
from vagaxcore.core.cache import SourceCache
from vagaxcore.core.config import load_config
from vagaxcore.core.platform_utils import atomic_write_text, open_path
from vagaxcore.core.query_catalog import (
    SkillMatcher,
    domain_evidence,
    ecosystem_gaps,
    skill_vocabulary,
    with_umbrella_skills,
)
from vagaxcore.core.runtime import collect_sources
from vagaxcore.core.storage import locked, read_json, write_json
from vagaxcore.scoring import fit_engine, scorer
from vagaxcore.sources import (
    catho,
    employer_page,
    get_sources,
    gupy,
    jobspy_boards,
    modality,
    solides,
)

INTERNSHIP_JOB_TYPES = frozenset({"vacancy_type_internship", "internship"})
DROP_OFF_TARGET = "Título fora da área configurada"
DROP_NO_EVIDENCE = "Sem evidência suficiente do perfil ou pack"
DROP_SENIOR = "Cargo sênior excluído pela configuração"
DROP_MANAGEMENT = "Cargo de gestão excluído pela configuração"
DROP_INTERNSHIP = "Estágio excluído (perfil formado/júnior)"
DROP_NOT_INTERNSHIP = "Não é estágio (modo apenas estágio)"
DROP_MODALITY_MISMATCH = "Modalidade fora da preferência"
DROP_CONTRACT_MISMATCH = "Tipo de contrato fora da preferência"
DROP_EXPIRED_DATE = "Fora da janela de dias configurada"

CONTRACT_LABELS = {
    "vacancy_type_effective": "CLT",
    "vacancy_legal_entity": "PJ",
    "vacancy_type_temporary": "Temporário",
    "vacancy_type_internship": "Estágio",
    "vacancy_type_apprentice": "Aprendiz",
    "vacancy_type_freelancer": "Freelancer",
    "vacancy_type_trainee": "Trainee",
    "vacancy_type_talent_pool": "Banco de talentos",
    "full_time": "Tempo integral",
    "part_time": "Meio período",
    "contract": "Contrato",
    "temporary": "Temporário",
    "internship": "Estágio",
}

AFFIRMATIVE_PATTERNS: dict[str, tuple[str, str]] = {
    "mulheres": ("Afirmativa para mulheres", r"\b(?:exclusiv[ao]|afirmativ[ao])\s+(?:para\s+)?mulheres\b"),
    "pcd": ("Afirmativa para PcD", r"\b(?:exclusiv[ao]|afirmativ[ao])\s+(?:para\s+)?pcd\b"),
    "negros": (
        "Afirmativa para pessoas negras",
        r"\b(?:exclusiv[ao]|afirmativ[ao])\s+(?:para\s+)?(?:pessoas\s+)?(?:negr[ao]s?|pret[ao]s?|pard[ao]s?)\b",
    ),
    "lgbtqia+": ("Afirmativa LGBTQIA+", r"\b(?:exclusiv[ao]|afirmativ[ao])\s+(?:para\s+)?lgbtqia\+?\b"),
    "50+": ("Afirmativa 50+", r"\b(?:exclusiv[ao]|afirmativ[ao])\s+(?:para\s+)?50\+\b"),
}

SCORE_BANDS = (
    ("Alto (75 a 100)", 75, "s-high"),
    ("Bom (60 a 74)", 60, "s-medium"),
    ("Médio (45 a 59)", 45, "s-low"),
    ("Baixo (até 44)", 0, "s-poor"),
)


def _norm(value: object) -> str:
    folded = unicodedata.normalize("NFKD", str(value or "")).encode("ascii", "ignore").decode("ascii")
    return " ".join(folded.lower().split())


def _evidence_rank(evidence: dict[str, Any] | None) -> int:
    if not isinstance(evidence, dict):
        return 0
    basis = str(evidence.get("basis") or "")
    confidence = str(evidence.get("confidence") or "")
    if basis == "first_publication" and confidence == "high":
        return 4
    if basis == "employer_publication" and confidence == "high":
        return 3
    if basis in ("employer_publication", "first_publication") and confidence == "medium":
        return 2
    if evidence.get("value") and evidence.get("source"):
        return 1
    return 0


def _url_key(url: str) -> str:
    parts = urlsplit(str(url or ""))
    if not parts.netloc:
        return ""
    query = [(k, v) for k, v in parse_qsl(parts.query) if not k.startswith("utm_")]
    qstr = "&".join(f"{k}={v}" for k, v in sorted(query))
    return f"{parts.netloc.lower()}{parts.path.rstrip('/')}" + (f"?{qstr}" if qstr else "")


def safe_http_url(url: object) -> str:
    """Allow only absolute ``http://`` or ``https://`` URLs to prevent javascript:/data: XSS."""
    raw = str(url or "").strip()
    if not raw:
        return ""
    parts = urlsplit(raw)
    if parts.scheme.lower() in ("http", "https") and parts.netloc:
        return raw
    return ""


def _posting_keys(job: dict[str, Any]) -> list[str]:
    keys: list[str] = []
    req_id = str(job.get("requisition_id") or "").strip()
    req_src = _norm(job.get("requisition_source") or "")
    if req_id and req_src:
        keys.append(f"{req_src}:{req_id}")
    for candidate_url in (job.get("apply_url"), job.get("url")):
        url = str(candidate_url or "")
        match = re.search(r"gupy\.io/job/(\d+)", url, re.I)
        if match:
            keys.append(f"gupy:{match.group(1)}")
        match = re.search(r"jobs\.quickin\.io/[^/]+/jobs/([0-9a-f]{24})", url, re.I)
        if match:
            keys.append(f"quickin:{match.group(1)}")
        match = re.search(r"solides\.com\.br/vaga/(\d+)", url, re.I)
        if match:
            keys.append(f"solides:{match.group(1)}")
    return list(dict.fromkeys(keys))


def _cross_source_key(job: dict[str, Any]) -> str:
    title = _norm(job.get("title") or "")
    raw_city = _norm(str(job.get("location") or "").split(",")[0])
    mod = _norm(job.get("modality") or "")
    remote_tokens = ("remoto", "remote", "home office", "home-office", "anywhere")
    is_remote = mod in remote_tokens or raw_city in remote_tokens
    if is_remote and raw_city in ("", *remote_tokens, "brasil", "brazil"):
        city = "remoto"
    else:
        city = raw_city
    return f"{title}|{city}"


def _different_companies(left: dict[str, Any], right: dict[str, Any]) -> bool:
    a, b = _norm(left.get("company") or ""), _norm(right.get("company") or "")
    hidden = {"", "confidencial", "empresa confidencial", "nao informada", "sigilosa"}
    return bool(a not in hidden and b not in hidden and a != b)


def _merge_modality(target: dict[str, Any], incoming: dict[str, Any]) -> None:
    if not target.get("modality") and incoming.get("modality"):
        target["modality"] = incoming["modality"]
    if not target.get("modality_employer") and incoming.get("modality_employer"):
        target["modality_employer"] = incoming["modality_employer"]
        target["modality"] = incoming["modality_employer"]


def deduplicate(jobs: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Merge duplicate listings across boards when posting identity evidence matches."""
    seen_ids: set[tuple[str, str]] = set()
    unique: list[dict[str, Any]] = []
    by_posting: dict[str, list[dict[str, Any]]] = {}
    by_url: dict[str, dict[str, Any]] = {}
    by_key: dict[str, list[dict[str, Any]]] = {}

    for raw in jobs:
        source = str(raw.get("source") or "")
        ident = str(raw.get("id") or "")
        if ident and (source, ident) in seen_ids:
            continue

        posting_keys = _posting_keys(raw)
        url_k = _url_key(str(raw.get("url") or ""))
        cross_k = _cross_source_key(raw)
        match: dict[str, Any] | None = None

        for pk in posting_keys:
            match = next((p for p in by_posting.get(pk, []) if str(p.get("source")) != source), None)
            if match is not None:
                break

        if match is None and url_k and url_k in by_url and str(by_url[url_k].get("source")) != source:
            match = by_url[url_k]

        if match is None and cross_k != "|":
            left_req = freshness.requisition_key(raw)
            for previous in by_key.get(cross_k, []):
                if str(previous.get("source")) == source:
                    continue
                right_req = freshness.requisition_key(previous)
                if left_req and right_req and left_req != right_req:
                    continue
                if _different_companies(raw, previous):
                    continue
                match = previous
                break

        if ident:
            seen_ids.add((source, ident))

        if match is None:
            added = dict(raw)
            unique.append(added)
            by_key.setdefault(cross_k, []).append(added)
            if url_k:
                by_url[url_k] = added
            for pk in posting_keys:
                by_posting.setdefault(pk, []).append(added)
        else:
            if ident:
                match.setdefault("also_ids", []).append(ident)
            if not match.get("company") and raw.get("company"):
                match["company"] = raw["company"]
            _merge_modality(match, raw)
            if _evidence_rank(raw.get("publication_evidence")) > _evidence_rank(match.get("publication_evidence")):
                match["publication_evidence"] = raw["publication_evidence"]
                if raw.get("posted_at"):
                    match["posted_at"] = raw["posted_at"]
            for field in ("requisition_id", "requisition_source", "deadline", "updated_at", "apply_url"):
                if raw.get(field) and not match.get(field):
                    match[field] = raw[field]
            if len(str(raw.get("description") or "")) > len(str(match.get("description") or "")):
                match["description"] = raw["description"]
            for pk in posting_keys:
                bucket = by_posting.setdefault(pk, [])
                if match not in bucket:
                    bucket.append(match)
    return unique


def is_internship(job: dict[str, Any]) -> bool:
    """Return True if the job explicitly indicates an internship."""
    job_type = str(job.get("job_type") or job.get("employment_type") or "").lower()
    if job_type in INTERNSHIP_JOB_TYPES:
        return True
    title_norm = _norm(job.get("title") or "")
    desc_norm = _norm(job.get("description") or "")
    if re.search(r"\b(?:estagio|estagiario|estagiaria|intern|internship)\b", title_norm):
        return True
    return bool(re.search(r"\b(?:vaga de estagio|programa de estagio|bolsa[- ]auxilio|termo de compromisso)\b", desc_norm))


def _is_senior_title(title: str) -> bool:
    normalized = re.sub(r"\bS\.?R\.?\b|\bIII\b", "senior", title, flags=re.I)
    return bool(re.search(r"\bsenior\b", _norm(normalized)))


def _is_management_title(title: str) -> bool:
    # An art director is a design role, not a management one.
    pattern = r"\b(?:gerentes?|coordenador(?:as?|es)?|head of|diretor(?:as?|es)?)\b(?!(?:\(a\)|/a)? de arte\b)"
    folded = _norm(title)
    # "Gerência de TI" is the job; in "Analista de Gerência de Redes" it is only the subject.
    return bool(re.search(pattern, folded) or re.match(r"gerencias?\b", folded))


def _is_off_target_title(title: str, config: dict[str, Any]) -> bool:
    terms = (config.get("search") or {}).get("exclude_title_terms") or []
    folded = _norm(title)
    return any(
        re.search(rf"(?<![a-z0-9]){re.escape(_norm(term))}(?![a-z0-9])", folded)
        for term in terms
        if str(term).strip()
    )


def _is_talent_pool(job: dict[str, Any], config: dict[str, Any]) -> bool:
    if job.get("job_type") == "vacancy_type_talent_pool":
        return True
    terms = (config.get("action_priority") or {}).get(
        "continuous_recruitment_terms",
        ["banco de talentos", "banco de curriculos", "talent pool", "future opportunities"],
    )
    title = _norm(job.get("title") or "")
    return any(re.search(rf"\b{re.escape(_norm(term))}\b", title) for term in terms)


def _parse_date_days(value: object, today: datetime) -> int | None:
    raw = str(value or "")[:10]
    if not re.match(r"^\d{4}-\d{2}-\d{2}$", raw):
        return None
    try:
        dt = datetime.strptime(raw, "%Y-%m-%d").replace(tzinfo=UTC)
    except ValueError:
        return None
    return (today.date() - dt.date()).days


def _deadline_days(job: dict[str, Any], today: datetime) -> int | None:
    raw = str(job.get("deadline") or "")[:10]
    if not re.match(r"^\d{4}-\d{2}-\d{2}$", raw):
        return None
    try:
        dt = datetime.strptime(raw, "%Y-%m-%d").date()
    except ValueError:
        return None
    return (dt - today.date()).days


def _detect_modality_kind(job: dict[str, Any]) -> str:
    """Return canonical modality ('remoto', 'hibrido', 'presencial') or '' when unknown."""
    mod = _norm(job.get("modality") or "")
    if "hibrid" in mod or "hybrid" in mod:
        return "hibrido"
    if any(t in mod for t in ("remot", "home office", "home-office", "anywhere", "teletrabalho")):
        return "remoto"
    if any(t in mod for t in ("presencial", "on-site", "onsite", "on site")):
        return "presencial"
    return ""


def _detect_contract_kind(job: dict[str, Any]) -> str:
    """Return canonical contract type ('estagio', 'trainee', 'clt', 'pj') or '' when unknown."""
    if is_internship(job):
        return "estagio"
    job_type = str(job.get("job_type") or job.get("employment_type") or "").strip().lower()
    if job_type in ("vacancy_type_trainee", "trainee"):
        return "trainee"
    title_norm = _norm(job.get("title") or "")
    if re.search(r"\btrainee\b", title_norm):
        return "trainee"
    if job_type in ("vacancy_type_effective", "clt"):
        return "clt"
    if job_type in ("vacancy_legal_entity", "vacancy_type_freelancer", "pj"):
        return "pj"
    combined = f"{title_norm} {_norm(job.get('description') or '')}"
    has_clt = bool(re.search(r"\b(?:regime\s+clt|contrato\s+clt|efetivo\s+clt|clt)\b", combined))
    has_pj = bool(re.search(r"\b(?:regime\s+pj|contrato\s+pj|pessoa\s+juridica|pj)\b", combined))
    if has_clt and not has_pj:
        return "clt"
    if has_pj and not has_clt:
        return "pj"
    return ""


def filter_jobs(
    jobs: list[dict[str, Any]],
    config: dict[str, Any],
    *,
    protected_ids: set[str] | None = None,
    dropped: list[dict[str, Any]] | None = None,
    now: datetime | None = None,
) -> list[dict[str, Any]]:
    """Apply pack exclusions, seniority mode filters, preferences, and date window."""
    search = config.get("search") or {}
    protected = protected_ids or set()
    max_days = int(search.get("max_days") or 0)
    exclude_senior = bool(search.get("exclude_senior", False))
    exclude_mgmt = bool(search.get("exclude_management", False))
    exclude_internships = bool(search.get("exclude_internships", False))
    only_internships = bool(search.get("only_internships", False))
    preferred_modalities = {
        _norm(m)
        for m in (search.get("preferred_modalities") or [])
        if _norm(m) in {"remoto", "hibrido", "presencial"}
    }
    preferred_contracts = {
        _norm(c)
        for c in (search.get("preferred_contracts") or [])
        if _norm(c) in {"estagio", "trainee", "clt", "pj"}
    }
    today = now or datetime.now(UTC)

    area = active_area(config)
    kept: list[dict[str, Any]] = []
    for job in jobs:
        job_id = str(job.get("id") or "")
        if job_id in protected:
            kept.append(job)
            continue
        title = str(job.get("title") or "")
        reason: str | None = None
        if _is_off_target_title(title, config):
            reason = DROP_OFF_TARGET
        elif area and not area_evidence(job, area):
            reason = DROP_OFF_TARGET
        elif only_internships and not is_internship(job):
            reason = DROP_NOT_INTERNSHIP
        elif exclude_internships and is_internship(job):
            reason = DROP_INTERNSHIP
        elif exclude_senior and _is_senior_title(title):
            reason = DROP_SENIOR
        elif exclude_mgmt and _is_management_title(title):
            reason = DROP_MANAGEMENT
        elif preferred_modalities:
            detected_mod = _detect_modality_kind(job)
            if detected_mod and detected_mod not in preferred_modalities:
                reason = DROP_MODALITY_MISMATCH
        if reason is None and preferred_contracts:
            detected_contract = _detect_contract_kind(job)
            if preferred_contracts == {"estagio"} and detected_contract != "estagio":
                reason = DROP_NOT_INTERNSHIP
            elif detected_contract and detected_contract not in preferred_contracts:
                reason = DROP_CONTRACT_MISMATCH
        if reason is None and max_days > 0:
            days = _parse_date_days(job.get("posted_at") or job.get("freshness_date"), today)
            if days is not None and days > max_days:
                reason = DROP_EXPIRED_DATE

        if reason:
            if dropped is not None:
                dropped.append({
                    "id": job_id,
                    "title": title,
                    "company": str(job.get("company") or ""),
                    "source": str(job.get("source") or ""),
                    "reason": reason,
                })
            continue
        kept.append(job)
    return kept


def _priority_labels(job: dict[str, Any], config: dict[str, Any]) -> list[dict[str, str]]:
    """Opt-in affirmative/inclusive badges (never inflate the displayed Fit score)."""
    configured = {_norm(g) for g in (config.get("profile") or {}).get("affirmative_groups") or []}
    if not configured:
        return []
    text = _norm(f"{job.get('title', '')} {job.get('description', '')}")
    labels: list[dict[str, str]] = []
    for group_key, (label, pattern) in AFFIRMATIVE_PATTERNS.items():
        if _norm(group_key) not in configured:
            continue
        if group_key == "pcd" and job.get("pwd") and re.search(pattern, text):
            labels.append({"kind": "affirmative", "label": label})
        elif re.search(pattern, text):
            labels.append({"kind": "affirmative", "label": label})
    return labels


def _is_reposter(job: dict[str, Any], config: dict[str, Any]) -> bool:
    company = _norm(job.get("company") or "")
    reposters = (config.get("search") or {}).get("reposters") or []
    return any(re.search(rf"\b{re.escape(_norm(name))}\b", company) for name in reposters)


def _synonym_canon(config: dict[str, Any]) -> dict[str, str]:
    canon: dict[str, str] = {}
    for group in config.get("synonyms") or []:
        if not group:
            continue
        head = str(group[0])
        for term in group:
            canon.setdefault(_norm(term), head)
    for tier_pairs in ((config.get("search") or {}).get("query_pairs") or {}).values():
        for pair in tier_pairs or []:
            if isinstance(pair, dict) and pair.get("pt") and pair.get("en"):
                canon.setdefault(_norm(pair["en"]), str(pair["pt"]))
                canon.setdefault(_norm(pair["pt"]), str(pair["pt"]))
    return canon


def _highlight_terms(config: dict[str, Any]) -> list[str]:
    terms = [str(s).strip() for s in (config.get("candidate") or {}).get("skills") or [] if str(s).strip()]
    return with_umbrella_skills(list(dict.fromkeys(terms)), config)


def _selected_tracks(config: dict[str, Any]) -> set[str]:
    return {
        str(t).strip().lower()
        for t in ((config.get("profile") or {}).get("selected_tracks") or [])
        if str(t).strip()
    }


def _scope_alerts(job: dict[str, Any], config: dict[str, Any]) -> list[dict[str, Any]]:
    """Return pack-defined scope-creep alerts applicable to the user's selected tracks."""
    rules = config.get("scope_alerts") or []
    if not rules:
        return []
    selected = _selected_tracks(config)
    text = _norm(f"{job.get('title', '')} {job.get('description', '')}")
    alerts: list[dict[str, Any]] = []
    for rule in rules:
        if not isinstance(rule, dict):
            continue
        skip = {str(t).strip().lower() for t in (rule.get("skip_tracks") or []) if str(t).strip()}
        if skip and selected and selected.issubset(skip):
            continue
        if skip and selected and (skip & selected):
            continue
        matches: list[str] = []
        seen_norm: set[str] = set()
        for sig in rule.get("signals") or []:
            sig_str = str(sig).strip()
            sig_norm = _norm(sig_str)
            if sig_norm and sig_norm not in seen_norm and _contains_signal(text, sig_str):
                seen_norm.add(sig_norm)
                matches.append(sig_str)
        if matches:
            alerts.append({
                "key": str(rule.get("key") or ""),
                "label": str(rule.get("label") or ""),
                "detail": str(rule.get("detail") or ""),
                "matches": matches[:5],
            })
    return alerts


def _info_badges(job: dict[str, Any], config: dict[str, Any]) -> list[dict[str, Any]]:
    """Return neutral informational badges (e.g. portfolio requirement) that never lower Fit."""
    rules = config.get("info_signals") or []
    if not rules:
        return []
    text = _norm(f"{job.get('title', '')} {job.get('description', '')}")
    badges: list[dict[str, Any]] = []
    for rule in rules:
        if not isinstance(rule, dict):
            continue
        matches: list[str] = []
        seen_norm: set[str] = set()
        for sig in rule.get("signals") or []:
            sig_str = str(sig).strip()
            sig_norm = _norm(sig_str)
            if sig_norm and sig_norm not in seen_norm and _contains_signal(text, sig_str):
                seen_norm.add(sig_norm)
                matches.append(sig_str)
        if matches:
            badges.append({
                "key": str(rule.get("key") or ""),
                "label": str(rule.get("label") or ""),
                "detail": str(rule.get("detail") or ""),
                "matches": matches[:4],
            })
    return badges


def _excluded_gap_terms(config: dict[str, Any], canon: dict[str, str]) -> set[str]:
    """Normalized terms and synonym groups excluded from gap scoring (scope alerts & info signals)."""
    selected = _selected_tracks(config)
    excluded: set[str] = set()
    for rule in config.get("scope_alerts") or []:
        if not isinstance(rule, dict):
            continue
        skip = {str(t).strip().lower() for t in (rule.get("skip_tracks") or []) if str(t).strip()}
        if skip and selected and (skip & selected):
            continue
        for sig in rule.get("signals") or []:
            norm_sig = _norm(sig)
            if norm_sig:
                excluded.add(norm_sig)
                excluded.add(_norm(canon.get(norm_sig, norm_sig)))
    for rule in config.get("info_signals") or []:
        if not isinstance(rule, dict):
            continue
        for sig in rule.get("signals") or []:
            norm_sig = _norm(sig)
            if norm_sig:
                excluded.add(norm_sig)
                excluded.add(_norm(canon.get(norm_sig, norm_sig)))
    return excluded


def _gap_terms(
    job: dict[str, Any],
    config: dict[str, Any],
    highlights: list[str],
    eco_gaps: list[str],
    matcher: SkillMatcher,
) -> list[str]:
    text = _norm(f"{job.get('title', '')} {job.get('description', '')}")
    confirmed = {_norm(h) for h in highlights}
    canon = _synonym_canon(config)
    confirmed_groups = {_norm(canon.get(h, h)) for h in confirmed}
    excluded_groups = _excluded_gap_terms(config, canon)

    # Catalog evidence also matches related terms; a gap must be named by the job itself
    # and never belong to active scope alerts or neutral info signals.
    gaps: list[str] = []
    for eco in eco_gaps:
        norm_eco = _norm(eco)
        eco_group = _norm(canon.get(norm_eco, norm_eco))
        if norm_eco in excluded_groups or eco_group in excluded_groups:
            continue
        if matcher.names(text, eco):
            gaps.append(eco)

    keywords_map = config.get("keywords") or {}
    selected = _selected_tracks(config)
    matching_keys = [k for k in keywords_map if str(k).strip().lower() in selected] if selected else []
    if matching_keys:
        vocab: list[str] = []
        seen_vocab: set[str] = set()
        selected_norms: set[str] = set()
        for key in matching_keys:
            for kw in keywords_map.get(key) or []:
                norm_kw = _norm(kw)
                if norm_kw and norm_kw not in seen_vocab:
                    seen_vocab.add(norm_kw)
                    selected_norms.add(norm_kw)
                    vocab.append(str(kw))
        for umbrella, tools in (config.get("skill_families") or {}).items():
            umb_norm = _norm(umbrella)
            tool_norms = {_norm(t) for t in tools or [] if str(t).strip()}
            if umb_norm in selected_norms or (tool_norms & selected_norms):
                for tool in tools or []:
                    norm_tool = _norm(tool)
                    if norm_tool and norm_tool not in seen_vocab:
                        seen_vocab.add(norm_tool)
                        vocab.append(str(tool))
    else:
        vocab = skill_vocabulary(config)

    for kw in vocab:
        norm_kw = _norm(kw)
        group = _norm(canon.get(norm_kw, norm_kw))
        if group in confirmed_groups or norm_kw in excluded_groups or group in excluded_groups:
            continue
        if matcher.names(text, kw):
            gaps.append(kw)
    return fit_engine.unique_gaps(gaps, canon)[:8]


def _contains_signal(text: str, signal: str) -> bool:
    """Return True when normalized ``signal`` appears in ``text`` on word boundaries."""
    s_norm = _norm(signal)
    if not s_norm or s_norm not in text:
        return False
    return re.search(rf"(?<![a-z0-9]){re.escape(s_norm)}(?![a-z0-9])", text) is not None


def _classify_track(job: dict[str, Any], config: dict[str, Any]) -> str:
    """Assign a pack-driven track key (e.g. fullstack, backend, data_ai) or 'other'."""
    tracks = config.get("tracks") or []
    title_norm = _norm(job.get("title") or "")
    body_norm = _norm(job.get("description") or "")

    # An explicit Fullstack title always wins even when the body lists many backend/frontend tools.
    for track in tracks:
        if str(track.get("key") or "") == "fullstack":
            if any(_contains_signal(title_norm, sig) for sig in (track.get("signals") or []) if _norm(sig)):
                return "fullstack"
            break

    best_key = "other"
    best_score = 0
    for track in tracks:
        key = str(track.get("key") or "")
        signals = track.get("signals") or []
        score = 0
        for sig in signals:
            if not _norm(sig):
                continue
            if _contains_signal(title_norm, sig):
                score += 3
            elif _contains_signal(body_norm, sig):
                score += 1
        if score > best_score:
            best_score = score
            best_key = key
    return best_key


# A letter must follow "<": "menos de < 2 anos e > 1 projeto" is text, not a tag.
_HTML_TAG = re.compile(r"</?[a-zA-Z!][^<>]*>")


def _format_description(raw_text: str, covered: list[str], gaps: list[str]) -> str:
    """Escape raw job text first (XSS-safe), then highlight covered terms and gaps in one pass."""
    plain = re.sub(r"<br\s*/?>|</(?:p|div|li|h[1-6])>", "\n", str(raw_text or ""), flags=re.I)
    plain = _HTML_TAG.sub(" ", plain)
    plain = html_lib.unescape(plain)
    escaped = html_lib.escape(plain.strip())

    term_classes: dict[str, str] = {}
    display_terms: dict[str, str] = {}
    for term in covered:
        clean = str(term).strip()
        key = clean.casefold()
        if len(clean) >= 2 and key not in term_classes:
            term_classes[key] = "hl-hit"
            display_terms[key] = clean
    for term in gaps:
        clean = str(term).strip()
        key = clean.casefold()
        if len(clean) >= 2 and key not in term_classes:
            term_classes[key] = "hl-gap"
            display_terms[key] = clean

    if not term_classes:
        return escaped.replace("\n", "<br>\n")

    ordered = sorted(display_terms.values(), key=len, reverse=True)
    escaped_map = {html_lib.escape(t).casefold(): term_classes[t.casefold()] for t in ordered}
    pattern = re.compile(
        rf"(?<![A-Za-z0-9])({'|'.join(re.escape(html_lib.escape(t)) for t in ordered)})(?![A-Za-z0-9])",
        re.I,
    )

    def _replace(match: re.Match[str]) -> str:
        token = match.group(1)
        css_class = escaped_map.get(token.casefold(), "hl-gap")
        return f'<mark class="{css_class}">{token}</mark>'

    highlighted = pattern.sub(_replace, escaped)
    return highlighted.replace("\n", "<br>\n")


def _truncate_summary(description: str, limit: int = 240) -> str:
    """Strip HTML tags and truncate on a word boundary with an ellipsis when needed."""
    plain = html_lib.unescape(_HTML_TAG.sub(" ", str(description or "")))
    plain = re.sub(r"\s+", " ", plain).strip()
    if len(plain) <= limit:
        return plain
    cut = plain[:limit]
    last_space = cut.rfind(" ")
    if last_space >= int(limit * 0.6):
        cut = cut[:last_space]
    return cut.rstrip(" ,;:-.") + "…"


def _modality_label(job: dict[str, Any]) -> str:
    mod = _norm(job.get("modality") or "")
    if "hibrid" in mod or "hybrid" in mod:
        return "Híbrida"
    if any(t in mod for t in ("remot", "home office", "home-office", "anywhere")):
        return "Remota"
    if any(t in mod for t in ("presencial", "on-site", "onsite", "on site")):
        return "Presencial"
    return "Não identificada"


def _bars(counter: Counter[str], order: list[str] | None = None) -> list[dict[str, Any]]:
    keys = order or [key for key, _ in counter.most_common()]
    top = max(counter.values(), default=0) or 1
    return [
        {"label": key, "count": counter[key], "pct": round(100 * counter[key] / top)}
        for key in keys
        if counter[key]
    ]


def score_all(
    jobs: list[dict[str, Any]],
    config: dict[str, Any],
    *,
    dropped: list[dict[str, Any]] | None = None,
    protected_ids: set[str] | None = None,
    now: datetime | None = None,
) -> list[dict[str, Any]]:
    """Score filtered jobs using transparent ATS-aware Fit breakdown."""
    highlights = _highlight_terms(config)
    canon = _synonym_canon(config)
    matcher = SkillMatcher(config)
    protected = protected_ids or set()
    today = now or datetime.now(UTC)
    has_catalog = bool((config.get("search") or {}).get("query_pairs"))
    min_score = int((config.get("search") or {}).get("min_score", 30))
    loc_priority = (config.get("search") or {}).get("location_priority") or {}
    tracks_by_key = {str(t.get("key")): t for t in (config.get("tracks") or [])}

    scored: list[dict[str, Any]] = []
    for raw in jobs:
        job_id = str(raw.get("id") or "")
        is_protected = job_id in protected
        result = scorer.score_job(raw, config)
        evidence = domain_evidence(raw, config)
        if not is_protected and has_catalog and not evidence and result.role == 0 and result.technical == 0:
            if dropped is not None:
                dropped.append({
                    "id": job_id,
                    "title": str(raw.get("title") or ""),
                    "company": str(raw.get("company") or ""),
                    "source": str(raw.get("source") or ""),
                    "reason": DROP_NO_EVIDENCE,
                })
            continue

        eco_gaps = ecosystem_gaps(evidence, config)
        gaps = _gap_terms(raw, config, highlights, eco_gaps, matcher)
        parts = fit_engine.fit(
            raw,
            config,
            highlights=highlights,
            canon=canon,
            gaps=gaps,
            evidence_terms=[m["term"] for m in evidence],
            seniority_level=result.seniority_level,
            mismatch_evidence=result.seniority_mismatch_evidence,
            in_text=lambda term, text: matcher.count(text, term) > 0,
        )
        total = int(parts["score"])
        if not is_protected and not evidence and total < min_score:
            if dropped is not None:
                dropped.append({
                    "id": job_id,
                    "title": str(raw.get("title") or ""),
                    "company": str(raw.get("company") or ""),
                    "source": str(raw.get("source") or ""),
                    "reason": DROP_NO_EVIDENCE,
                })
            continue

        labels = _priority_labels(raw, config)
        scope_alerts = _scope_alerts(raw, config)
        info_badges = _info_badges(raw, config)
        track_key = _classify_track(raw, config)
        track_info = tracks_by_key.get(track_key) or {"key": "other", "label": "Outros", "color": "#94a3b8"}
        loc_tier, _ = location_tiers.classify(raw, loc_priority)
        days_ago = _parse_date_days(raw.get("freshness_date") or raw.get("posted_at"), today)
        dl_days = _deadline_days(raw, today)
        contract = CONTRACT_LABELS.get(str(raw.get("job_type") or raw.get("employment_type") or ""), "")
        description = str(raw.get("description") or "")

        scored.append({
            **raw,
            "url": safe_http_url(raw.get("url")),
            "apply_url": safe_http_url(raw.get("apply_url")),
            "score": total,
            "technical": parts["technical"],
            "role": parts["role"],
            "location_score": parts["location_score"],
            "seniority": parts["seniority"],
            "seniority_level": result.seniority_level,
            "seniority_mode": parts["seniority_mode"],
            "technical_detail": parts["technical_detail"],
            "role_detail": parts["role_detail"],
            "location_detail": parts["location_detail"],
            "seniority_detail": parts["seniority_detail"],
            "covered_terms": parts["covered_terms"],
            "gaps": gaps,
            "optional_gaps": [term for term in gaps if term in parts["optional_terms"]],
            "track": track_key,
            "track_label": track_info["label"],
            "track_color": track_info["color"],
            "location_tier": loc_tier,
            "modality_label": _modality_label(raw),
            "contract_label": contract,
            "is_internship": is_internship(raw),
            "talent_pool": _is_talent_pool(raw, config),
            "reposter": _is_reposter(raw, config),
            "priority_labels": labels,
            "scope_alerts": scope_alerts,
            "info_badges": info_badges,
            "affirmative": any(lbl["kind"] == "affirmative" for lbl in labels),
            "days_ago": days_ago,
            "deadline_days": dl_days,
            "is_recommended": total >= fit_engine.RECOMMENDED_MIN,
            "summary": _truncate_summary(description),
            "role_html": _format_description(description, parts["covered_terms"], gaps),
        })

    return sorted(
        scored,
        key=lambda j: (
            bool(j.get("talent_pool")),
            bool(j.get("reposter")),
            -int(j.get("score") or 0),
            j.get("days_ago") if j.get("days_ago") is not None else 9999,
            str(j.get("id") or ""),
        ),
    )


def build_market_context(
    jobs: list[dict[str, Any]],
    dropped: list[dict[str, Any]],
    config: dict[str, Any],
    history: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Compute aggregated analytics for the Mercado screen."""
    recommended = [j for j in jobs if j.get("is_recommended")]
    canon = _synonym_canon(config)

    gap_jobs: dict[str, list[dict[str, Any]]] = {}
    optional_counts: Counter[str] = Counter()
    for job in sorted(recommended or jobs, key=lambda j: -int(j.get("score") or 0)):
        terms = (canon.get(_norm(term), term) for term in (job.get("gaps") or []))
        optional = {canon.get(_norm(term), term) for term in (job.get("optional_gaps") or [])}
        for term in dict.fromkeys(terms):
            optional_counts[term] += term in optional
            gap_jobs.setdefault(term, []).append({
                "id": str(job.get("id") or ""),
                "title": str(job.get("title") or ""),
                "company": str(job.get("company") or ""),
                "score": int(job.get("score") or 0),
            })
    # A frequent plus must not rank above what actually blocks applications.
    top_gaps = sorted(
        gap_jobs.items(),
        key=lambda item: (optional_counts[item[0]] - len(item[1]), -len(item[1]), item[0].casefold()),
    )[:12]
    gap_top = max((len(items) for _, items in top_gaps), default=1)

    track_counts = Counter(str(j.get("track") or "other") for j in jobs)
    track_defs = {str(t.get("key")): t for t in (config.get("tracks") or [])}
    track_total = max(len(jobs), 1)
    track_rows = []
    for key, count in track_counts.most_common():
        info = track_defs.get(key) or {"label": "Outros", "color": "#94a3b8"}
        track_rows.append({
            "key": key,
            "label": info["label"],
            "color": info["color"],
            "count": count,
            "share": round(100 * count / track_total),
            "pct": round(100 * count / (max(track_counts.values(), default=0) or 1)),
        })

    bands: Counter[str] = Counter()
    for job in jobs:
        score = int(job.get("score") or 0)
        label = next(lbl for lbl, floor, _ in SCORE_BANDS if score >= floor)
        bands[label] += 1
    band_top = max(bands.values(), default=0) or 1

    drop_counts = Counter(str(d.get("reason") or "Outros") for d in dropped)

    return {
        "total": len(jobs),
        "recommended": len(recommended),
        "gaps": [
            {
                "term": term,
                "count": len(items),
                "required": len(items) - optional_counts[term],
                "optional": optional_counts[term],
                "pct": round(100 * (len(items) - optional_counts[term]) / gap_top),
                "optional_pct": round(100 * optional_counts[term] / gap_top),
                "jobs": items[:5],
            }
            for term, items in top_gaps
        ],
        "tracks": track_rows,
        "modality": _bars(
            Counter(str(j.get("modality_label") or _modality_label(j)) for j in jobs),
            ["Remota", "Híbrida", "Presencial", "Não identificada"],
        ),
        "bands": [
            {"label": lbl, "count": bands[lbl], "cls": cls, "pct": round(100 * bands[lbl] / band_top)}
            for lbl, _, cls in SCORE_BANDS
        ],
        "sources": _bars(Counter(str(j.get("source") or "Outra") for j in jobs)),
        "drops": _bars(drop_counts),
        "dropped_count": len(dropped),
        "history": (history or [])[-30:],
        "courses": [
            c for c in (config.get("study_courses") or []) if isinstance(c, dict) and c.get("title") and c.get("url")
        ],
    }


def _templates_dir() -> Path:
    return Path(__file__).resolve().parent / "web" / "templates"


def _load_history(path: Path) -> list[dict[str, Any]]:
    if not path.exists():
        return []
    rows = []
    for line in path.read_text(encoding="utf-8").splitlines():
        try:
            rows.append(json.loads(line))
        except ValueError:
            continue
    return sorted(rows, key=lambda r: str(r.get("date") or ""))[-30:]


def _append_history(path: Path, jobs: list[dict[str, Any]], dropped: list[dict[str, Any]]) -> None:
    today_iso = datetime.now().astimezone().date().isoformat()
    existing = [r for r in _load_history(path) if r.get("date") != today_iso]
    existing.append({
        "date": today_iso,
        "total": len(jobs),
        "recommended": sum(1 for j in jobs if j.get("is_recommended")),
        "dropped": len(dropped),
    })
    payload = "\n".join(json.dumps(row, ensure_ascii=False) for row in existing[-60:]) + "\n"
    atomic_write_text(path, payload)


DETAIL_FETCHERS = {
    "Gupy": gupy.fetch_detail,
    "Sólides": solides.fetch_detail,
    "Catho": catho.fetch_detail,
}
_DETAIL_ALLOWED_DOMAINS = {
    "Gupy": ("gupy.io",),
    "Sólides": ("solides.com.br",),
    "Catho": ("catho.com.br",),
}


def _url_matches_source_domain(source: str, url: str) -> bool:
    clean = safe_http_url(url)
    if not clean:
        return False
    host = (urlsplit(clean).hostname or "").lower().rstrip(".")
    allowed = _DETAIL_ALLOWED_DOMAINS.get(source, ())
    return any(host == dom or host.endswith(f".{dom}") for dom in allowed)


def _needs_detail_enrichment(job: dict[str, Any]) -> bool:
    source = str(job.get("source") or "")
    if source not in _DETAIL_ALLOWED_DOMAINS:
        return False
    url = str(job.get("url") or "")
    if not _url_matches_source_domain(source, url):
        return False
    desc_len = len(str(job.get("description") or "").strip())
    if desc_len < 600:
        return True
    return source in ("Gupy", "Catho") and not str(job.get("deadline") or "").strip()


def _merge_detail(job: dict[str, Any], detail: dict[str, Any]) -> dict[str, Any]:
    merged = dict(job)
    detail_desc = str(detail.get("description") or "").strip()
    if detail_desc and len(detail_desc) > len(str(merged.get("description") or "").strip()):
        merged["description"] = detail_desc[:12000]
    for field in ("company", "deadline", "updated_at", "requisition_id", "requisition_source", "about"):
        if detail.get(field) and not merged.get(field):
            merged[field] = detail[field]
    if detail.get("last_checked_at"):
        merged["last_checked_at"] = detail["last_checked_at"]
    if detail.get("check_source"):
        merged["check_source"] = detail["check_source"]
    if detail.get("published_date") and not merged.get("posted_at"):
        merged["posted_at"] = detail["published_date"]
    detail_ev = detail.get("publication_evidence")
    if isinstance(detail_ev, dict) and _evidence_rank(detail_ev) > _evidence_rank(merged.get("publication_evidence")):
        merged["publication_evidence"] = detail_ev
    return merged


_HIDDEN_COMPANIES = frozenset({"", "confidencial", "empresa confidencial", "nao informada", "sigilosa"})


def group_multicity(
    jobs: list[dict[str, Any]],
    *,
    protected_ids: set[str] | None = None,
) -> list[dict[str, Any]]:
    """Collapse identical company+title+modality postings across multiple cities into one card.

    Assumes ``jobs`` is already ordered by descending priority/Fit so the best-located
    variant stays primary. Protected application IDs are never collapsed away.
    """
    protected = protected_ids or set()
    grouped: list[dict[str, Any]] = []
    by_key: dict[tuple[str, str, str], dict[str, Any]] = {}

    for job in jobs:
        company_norm = _norm(job.get("company") or "")
        title_norm = _norm(job.get("title") or "")
        mod_norm = _norm(job.get("modality_label") or job.get("modality") or "")
        job_id = str(job.get("id") or "")

        if company_norm in _HIDDEN_COMPANIES or not title_norm or job_id in protected:
            grouped.append(dict(job))
            continue

        key = (company_norm, title_norm, mod_norm)
        primary = by_key.get(key)
        if primary is None:
            copy_job = dict(job)
            if copy_job.get("multi_city_locations"):
                copy_job["multi_city_locations"] = list(dict.fromkeys(copy_job["multi_city_locations"]))
            if copy_job.get("multi_city_variants"):
                copy_job["multi_city_variants"] = list(copy_job["multi_city_variants"])
            grouped.append(copy_job)
            by_key[key] = copy_job
            continue

        loc = str(job.get("location") or "").strip()
        primary_loc = str(primary.get("location") or "").strip()
        existing_locs: list[str] = list(primary.get("multi_city_locations") or [])
        seen_norms = {_norm(primary_loc)} | {_norm(x) for x in existing_locs}
        if loc and _norm(loc) not in seen_norms:
            existing_locs.append(loc)
            primary["multi_city_locations"] = existing_locs

        variants: list[dict[str, Any]] = list(primary.get("multi_city_variants") or [])
        existing_variant_ids = {str(v.get("id") or "") for v in variants}
        if job_id and job_id not in existing_variant_ids:
            variants.append({
                "id": job_id,
                "location": loc,
                "url": safe_http_url(job.get("url")),
                "score": int(job.get("score") or 0),
            })
            primary["multi_city_variants"] = variants

        if job_id:
            also = list(primary.get("also_ids") or [])
            if job_id not in also:
                also.append(job_id)
                primary["also_ids"] = also

    return grouped


_EMPTY_DETAIL_TTL = timedelta(hours=6)


def enrich_details(
    jobs: list[dict[str, Any]],
    cache_path: Path,
    *,
    allow_network: bool = True,
    max_fetch: int = 40,
    ttl_days: int = 7,
    fetchers: dict[str, Any] | None = None,
) -> tuple[list[dict[str, Any]], int]:
    """Enrich Gupy, Sólides, and Catho jobs with cached ``fetch_detail()`` results.

    A posting without details is tried again after a few hours, because the reason is often a
    timeout or a rate limit. The file is locked only to read and to save, never while waiting
    for the network, and an interrupted run keeps what it had already fetched.
    """
    active_fetchers = DETAIL_FETCHERS if fetchers is None else fetchers
    now = datetime.now(UTC)
    ttl = timedelta(days=max(1, int(ttl_days)))

    def _read() -> dict[str, Any]:
        stored = read_json(cache_path, {})
        return stored if isinstance(stored, dict) else {}

    with locked(cache_path):
        cached = _read()
    fresh: dict[str, Any] = {}

    try:
        enriched: list[dict[str, Any]] = []
        fetched_count = 0

        for job in jobs:
            source = str(job.get("source") or "")
            url = str(job.get("url") or "")
            if source not in active_fetchers or not _needs_detail_enrichment(job):
                enriched.append(job)
                continue

            cache_key = _url_key(url) or f"{source}:{job.get('id', '')}"
            entry = cached.get(cache_key)
            detail: dict[str, Any] | None = None
            cache_valid = False
            if isinstance(entry, dict) and entry.get("cached_at"):
                try:
                    ts = datetime.fromisoformat(str(entry["cached_at"]))
                    if ts.tzinfo is None:
                        ts = ts.replace(tzinfo=UTC)
                    stored = entry.get("detail")
                    detail = stored if isinstance(stored, dict) else None
                    cache_valid = now - ts < (ttl if detail else _EMPTY_DETAIL_TTL)
                except (ValueError, TypeError):
                    cache_valid = False

            if not cache_valid and allow_network and fetched_count < max_fetch:
                fetcher = active_fetchers[source]
                fetched_count += 1
                try:
                    fetched = fetcher(url)
                except Exception as exc:
                    print(f"  [{source}] erro ao detalhar vaga: {type(exc).__name__}")
                    fetched = None
                if isinstance(fetched, dict):
                    detail = fetched
                if isinstance(fetched, dict) or detail is None:  # A failure never erases older details.
                    fresh[cache_key] = {"cached_at": now.isoformat(), "detail": detail}
                    cached[cache_key] = fresh[cache_key]

            enriched.append(_merge_detail(job, detail) if detail else job)

    finally:
        if fresh:
            with locked(cache_path):
                write_json(cache_path, {**_read(), **fresh})

    return enriched, fetched_count


_STATIC_PAGES = {"/": "hoje.html", "/vagas": "vagas.html", "/mercado": "mercado.html"}


def _standalone_html(html: str, server_url: str) -> str:
    """Make a rendered page work from disk: embed assets and rewrite root-relative links."""
    static_dir = _templates_dir().parent / "static"

    def _asset(name: str) -> str:
        return (static_dir / name).read_text(encoding="utf-8")

    def _link(match: re.Match[str]) -> str:
        path, anchor = match.group(1), match.group(2) or ""
        target = _STATIC_PAGES.get(path) or f"{server_url}{path}"
        return f'href="{target}{anchor}"'

    html = re.sub(
        r'<link rel="stylesheet" href="/static/([\w.-]+)">',
        lambda m: f"<style>\n{_asset(m.group(1))}</style>",
        html,
    )
    html = re.sub(
        r'<script src="/static/([\w.-]+)"></script>',
        lambda m: f"<script>\n{_asset(m.group(1))}</script>",
        html,
    )
    html = re.sub(
        r'href="/static/([\w.-]+\.svg)"',
        lambda m: f'href="data:image/svg+xml,{quote(_asset(m.group(1)))}"',
        html,
    )
    return re.sub(r'href="(/[^"#]*)(#[^"]*)?"', _link, html)


def render_static_pages(
    output_dir: Path,
    jobs: list[dict[str, Any]],
    market: dict[str, Any],
    health: dict[str, Any],
    config: dict[str, Any],
    generated_at: str,
) -> None:
    """Render static HTML snapshots into ``data/output/``."""
    output_dir.mkdir(parents=True, exist_ok=True)
    env = Environment(loader=FileSystemLoader(str(_templates_dir())), autoescape=True)
    common = {
        "profile": config.get("profile", {}),
        "shortcuts": config.get("search_shortcuts", []),
        "generated_at": generated_at,
        "health": health,
        "seniority_mode": fit_engine.resolve_seniority_mode(config),
        "jobs_count": len(jobs),
    }
    hoje_html = env.get_template("hoje.html.j2").render(
        **common,
        active_tab="hoje",
        top_jobs=jobs[:25],
        jobs_json=jobs[:200],
    )
    vagas_html = env.get_template("vagas.html.j2").render(
        **common,
        active_tab="vagas",
        jobs=jobs,
        tracks=config.get("tracks") or [],
        sources=sorted({str(j.get("source") or "") for j in jobs if j.get("source")}),
    )
    mercado_html = env.get_template("mercado.html.j2").render(
        **common,
        active_tab="mercado",
        market=market,
    )
    server_url = f"http://127.0.0.1:{(config.get('server') or {}).get('port', 7433)}"
    atomic_write_text(output_dir / "hoje.html", _standalone_html(hoje_html, server_url))
    atomic_write_text(output_dir / "vagas.html", _standalone_html(vagas_html, server_url))
    atomic_write_text(output_dir / "mercado.html", _standalone_html(mercado_html, server_url))


_PIPELINE_HOOK_STAGES = ("post_dedup", "post_filter", "post_score")
_REGISTERED_HOOKS: dict[str, list[Any]] = {stage: [] for stage in _PIPELINE_HOOK_STAGES}
MANUAL_JOBS_FILE = "manual_jobs.json"
MANUAL_SOURCE = "Manual"


def evaluate_single_job(raw_job: dict[str, Any], config: dict[str, Any]) -> dict[str, Any]:
    """Sanitize, detect modality, and score a single manually supplied job."""
    job_id = str(raw_job.get("id") or "manual_preview")
    prepared = dict(raw_job)
    prepared["id"] = job_id
    prepared.setdefault("source", "Manual")
    prepared = posting_guard.sanitize_job(prepared)
    prepared = modality.fill_modality(prepared)
    return score_all([prepared], config, protected_ids={job_id})[0]


def register_pipeline_hook(stage: str, fn: Any) -> None:
    """Register an extension hook for ``post_dedup``, ``post_filter``, or ``post_score``."""
    if stage not in _REGISTERED_HOOKS:
        raise ValueError(f"Unsupported pipeline hook stage: {stage!r}")
    if not callable(fn):
        raise ValueError("Pipeline hook must be callable")
    _REGISTERED_HOOKS[stage].append(fn)


def clear_pipeline_hooks() -> None:
    """Remove all manually registered pipeline hooks (primarily for tests)."""
    for stage in _REGISTERED_HOOKS:
        _REGISTERED_HOOKS[stage].clear()


def _collect_hooks(
    explicit_hooks: dict[str, list[Any]] | None = None,
    *,
    include_entry_points: bool = True,
) -> dict[str, list[Any]]:
    discovered = plugins.discover_pipeline_hooks() if include_entry_points else {}
    merged: dict[str, list[Any]] = {}
    for stage in _PIPELINE_HOOK_STAGES:
        items = list(discovered.get(stage) or [])
        items.extend(_REGISTERED_HOOKS[stage])
        if explicit_hooks and stage in explicit_hooks:
            raw = explicit_hooks[stage]
            items.extend(raw if isinstance(raw, list) else [raw])
        merged[stage] = [fn for fn in items if callable(fn)]
    return merged


def _apply_manual_modalities(jobs: list[dict[str, Any]], overrides: Any) -> list[dict[str, Any]]:
    """Apply user-saved manual modality overrides from ``job_modalities.json``."""
    if not isinstance(overrides, dict) or not overrides:
        return jobs
    valid = {"remoto", "hibrido", "presencial"}
    updated: list[dict[str, Any]] = []
    for job in jobs:
        job_id = str(job.get("id") or "")
        raw_override = str(overrides.get(job_id) or "").strip().lower()
        if raw_override in valid:
            updated.append({
                **job,
                "modality": raw_override,
                "modality_source": "manual",
                "modality_confidence": "high",
            })
        else:
            updated.append(job)
    return updated


def run_pipeline(
    data_dir: Path,
    *,
    refresh: bool = False,
    rerender: bool = False,
    selected_sources: list[str] | None = None,
    playwright: bool = False,
    open_browser: bool = False,
    resolve_employer: bool = False,
    hooks: dict[str, list[Any]] | None = None,
) -> dict[str, Any]:
    """Execute the full VagaXcore local pipeline (or offline ``--rerender``)."""
    resolved = Path(data_dir).resolve()
    cache_dir = resolved / "cache"
    output_dir = resolved / "output"
    cache_dir.mkdir(parents=True, exist_ok=True)
    output_dir.mkdir(parents=True, exist_ok=True)

    config = load_config(resolved)
    config["_playwright_enabled"] = bool(playwright)
    cache = SourceCache(cache_dir)
    app_store = ApplicationStore(resolved / "applications.json")
    protected_ids = set(app_store.all().keys())
    manual_jobs_raw = read_json(resolved / MANUAL_JOBS_FILE, [])
    manual_jobs = [j for j in manual_jobs_raw if isinstance(j, dict)] if isinstance(manual_jobs_raw, list) else []
    for m_job in manual_jobs:
        if m_job.get("id"):
            protected_ids.add(str(m_job["id"]))
    manual_modalities = read_json(resolved / "job_modalities.json", {})
    jobs_path = output_dir / "jobs.json"
    raw_jobs_path = output_dir / "raw_jobs.json"
    active_hooks = _collect_hooks(hooks)

    raw_jobs: list[dict[str, Any]]
    raw_health: list[dict[str, Any]]
    if rerender:
        if raw_jobs_path.exists():
            raw_jobs = schemas.extract_jobs_list(read_json(raw_jobs_path, []))
        else:
            raw_jobs = schemas.extract_jobs_list(read_json(jobs_path, []))
            if raw_jobs:
                write_json(raw_jobs_path, raw_jobs)
        # Manual jobs come only from their own file, so deleted or edited ones do not return from here.
        collected = [j for j in raw_jobs if j.get("source") != MANUAL_SOURCE]
        if len(collected) != len(raw_jobs):
            raw_jobs = collected
            write_json(raw_jobs_path, raw_jobs)
        raw_health = []
    else:
        sources = get_sources(selected_sources)
        raw_jobs = collect_sources(config, sources, cache, refresh=refresh, decorate=False)
        raw_health = list(config.get("_source_health") or [])

    if manual_jobs:
        existing_ids = {str(j.get("id") or "") for j in raw_jobs if isinstance(j, dict)}
        for m_job in manual_jobs:
            if str(m_job.get("id") or "") not in existing_ids:
                raw_jobs.append(m_job)

    # Clean first: hidden text would make a posting look longer and win over a clean copy.
    deduped = deduplicate([posting_guard.sanitize_job(job) for job in raw_jobs])
    if not rerender:
        write_json(raw_jobs_path, deduped)
    deduped = [modality.fill_modality(job) for job in deduped]
    if resolve_employer and deduped:
        deduped, _ = employer_page.fill_from_employer(
            deduped,
            lambda j: j.get("apply_url") or j.get("url"),
            cache_path=cache_dir / "employer_modality.json",
        )
        deduped = [modality.fill_modality(job) for job in deduped]
    deduped = _apply_manual_modalities(deduped, manual_modalities)

    for hook in active_hooks["post_dedup"]:
        deduped = list(hook(deduped, config))

    dropped: list[dict[str, Any]] = []
    filtered = filter_jobs(deduped, config, protected_ids=protected_ids, dropped=dropped)

    for hook in active_hooks["post_filter"]:
        filtered = list(hook(filtered, config, dropped))

    search_cfg = config.get("search") or {}
    if search_cfg.get("enrich_details", True) and filtered:
        max_detail_fetch = int(search_cfg.get("max_detail_fetch", 40))
        filtered, _ = enrich_details(
            filtered,
            cache_dir / "job_details_cache.json",
            allow_network=not rerender,
            max_fetch=max_detail_fetch,
        )
        filtered = [modality.fill_modality(posting_guard.sanitize_job(job)) for job in filtered]
        filtered = _apply_manual_modalities(filtered, manual_modalities)

    freshness.annotate(filtered, resolved / "first_seen.observations.json")
    scored = score_all(filtered, config, dropped=dropped, protected_ids=protected_ids)
    if search_cfg.get("group_multicity", True):
        scored = group_multicity(scored, protected_ids=protected_ids)

    for hook in active_hooks["post_score"]:
        scored = list(hook(scored, config))

    prev_health = source_health.load_source_health(output_dir / "source_health.json")
    site_stats = dict(jobspy_boards.LAST_STATS_BY_SITE)
    if rerender:  # Nothing was collected: what is known about the sources is still the last collection.
        raw_health, site_stats = source_health.last_collection(prev_health)
    health_report = source_health.build_source_health(
        scored,
        raw_health,
        site_stats=site_stats,
        previous=prev_health,
    )
    if rerender and prev_health.get("checked_at"):
        health_report["checked_at"] = prev_health["checked_at"]
    source_health.save_source_health(health_report, output_dir / "source_health.json")

    details_map = {str(j["id"]): j.get("role_html", "") for j in scored if j.get("id")}
    write_json(jobs_path, scored)
    write_json(output_dir / "job_details.json", details_map)
    write_json(output_dir / "dropped.json", dropped)

    history_path = resolved / "history.jsonl"
    if not rerender:
        _append_history(history_path, scored, dropped)
    history = _load_history(history_path)
    market = build_market_context(scored, dropped, config, history=history)
    generated_at = datetime.now().astimezone().strftime("%d/%m/%Y %H:%M")

    status_payload = {
        "schema_version": schemas.JOBS_SCHEMA_VERSION,
        "generated_at": generated_at,
        "mode": "rerender" if rerender else "collect",
        "collected": len(raw_jobs),
        "deduped": len(deduped),
        "kept": len(scored),
        "recommended": sum(1 for j in scored if j.get("is_recommended")),
        "dropped": len(dropped),
        "source_health_alerts": health_report.get("alerts", []),
    }
    write_json(output_dir / "search_status.json", status_payload)
    render_static_pages(output_dir, scored, market, health_report, config, generated_at)

    if open_browser:
        open_path(output_dir / "hoje.html")
    return status_payload
