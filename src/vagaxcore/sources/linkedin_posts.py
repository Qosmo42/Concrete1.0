"""Optional BYOK discovery of public LinkedIn hiring posts via search APIs.

Supported providers (read strictly from environment or local ``.env``):
  - ``TAVILY_API_KEY`` (https://api.tavily.com/search)
  - ``SERPER_API_KEY`` (https://google.serper.dev/search)
  - ``BRAVE_API_KEY``  (https://api.search.brave.com/res/v1/web/search)

Zero LinkedIn login, zero cookies. Skips cleanly when no API key is configured.
"""
from __future__ import annotations

import re
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import requests

from vagaxcore.core.config import load_env_vars
from vagaxcore.core.query_catalog import queries_for_source
from vagaxcore.core.storage import read_json, write_json
from vagaxcore.sources.modality import detect_modality
from vagaxcore.sources.retry import stable_hash

PROVIDER_KEYS = (
    ("tavily", "TAVILY_API_KEY"),
    ("serper", "SERPER_API_KEY"),
    ("brave", "BRAVE_API_KEY"),
)
POST_URL_RE = re.compile(
    r"^https?://(?:[a-z0-9-]+\.)?linkedin\.com/(?:posts/[^/?#]+|feed/update/urn:li:(?:activity|share|ugcPost):\d+)",
    re.IGNORECASE,
)
HIRING_SIGNAL_RE = re.compile(
    r"\b(?:vaga|vagas|contratando|oportunidade|oportunidades|curriculo|currículo|cv|"
    r"candidat[aeo]|processo seletivo|recrutamento|hiring|open role|est[áa]gio)\b",
    re.IGNORECASE,
)
CLOSED_SIGNAL_RE = re.compile(
    r"\b(?:processo seletivo finalizado|vaga encerrada|vaga preenchida|vagas encerradas|inscri[cç][oõ]es encerradas)\b",
    re.IGNORECASE,
)
EMAIL_RE = re.compile(r"\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b")
_IGNORE_EMAIL_TOKENS = ("noreply", "no-reply", "example.com", "linkedin.com", "sentry.io")
_TRAILING_BRAND_RE = re.compile(r"\s*\|\s*LinkedIn\s*$", re.IGNORECASE)
_POST_PREFIX_RE = re.compile(r"^[^:|]{2,60}?\s+(?:on|no)\s+LinkedIn:\s*", re.IGNORECASE)

LAST_STATS: dict[str, Any] = {}


def resolve_provider(
    config: dict[str, Any],
    env: dict[str, str] | None = None,
) -> tuple[str | None, str]:
    """Return ``(provider_name, api_key)`` or ``(None, "")`` when unconfigured."""
    source_cfg = config.get("sources", {}).get("linkedin_posts", {})
    requested = str(source_cfg.get("provider") or "auto").strip().lower()
    env_map = env if env is not None else load_env_vars()
    for provider, var_name in PROVIDER_KEYS:
        if requested not in ("auto", provider):
            continue
        key = str(env_map.get(var_name) or "").strip()
        if key:
            return provider, key
    return None, ""


def _clean_title(raw_title: str, snippet: str) -> str:
    cleaned = _TRAILING_BRAND_RE.sub("", str(raw_title or "")).strip()
    cleaned = _POST_PREFIX_RE.sub("", cleaned).strip()
    if len(cleaned) >= 12:
        return cleaned[:140]
    first_line = str(snippet or "").strip().splitlines()[0] if snippet else ""
    return first_line[:140] or "Publicação de vaga no LinkedIn"


def _extract_emails(text: str) -> list[str]:
    found: list[str] = []
    for email in EMAIL_RE.findall(text or ""):
        low = email.lower()
        if not any(tok in low for tok in _IGNORE_EMAIL_TOKENS) and low not in found:
            found.append(low)
    return found


def _search_tavily(query: str, api_key: str, max_results: int = 8) -> list[dict[str, Any]]:
    resp = requests.post(
        "https://api.tavily.com/search",
        json={"api_key": api_key, "query": query, "max_results": max_results, "search_depth": "basic"},
        timeout=20,
    )
    resp.raise_for_status()
    items = resp.json().get("results") or []
    return [
        {"url": r.get("url", ""), "title": r.get("title", ""), "snippet": r.get("content", "")}
        for r in items
    ]


def _search_serper(query: str, api_key: str, max_results: int = 8) -> list[dict[str, Any]]:
    resp = requests.post(
        "https://google.serper.dev/search",
        headers={"X-API-KEY": api_key, "Content-Type": "application/json"},
        json={"q": query, "num": max_results, "gl": "br", "hl": "pt-br"},
        timeout=20,
    )
    resp.raise_for_status()
    items = resp.json().get("organic") or []
    return [
        {"url": r.get("link", ""), "title": r.get("title", ""), "snippet": r.get("snippet", "")}
        for r in items
    ]


def _search_brave(query: str, api_key: str, max_results: int = 8) -> list[dict[str, Any]]:
    resp = requests.get(
        "https://api.search.brave.com/res/v1/web/search",
        headers={"X-Subscription-Token": api_key, "Accept": "application/json"},
        params={"q": query, "count": max_results, "country": "BR"},
        timeout=20,
    )
    resp.raise_for_status()
    items = (resp.json().get("web") or {}).get("results") or []
    return [
        {"url": r.get("url", ""), "title": r.get("title", ""), "snippet": r.get("description", "")}
        for r in items
    ]


_SEARCH_DISPATCH = {
    "tavily": _search_tavily,
    "serper": _search_serper,
    "brave": _search_brave,
}


def to_job(item: dict[str, Any]) -> dict[str, Any] | None:
    """Convert a search result referencing a public LinkedIn post into a job record."""
    url = str(item.get("url") or "").split("?")[0].strip()
    if not POST_URL_RE.match(url):
        return None
    snippet = str(item.get("snippet") or "").strip()
    title_raw = str(item.get("title") or "").strip()
    combined = f"{title_raw}\n{snippet}"
    if not HIRING_SIGNAL_RE.search(combined) or CLOSED_SIGNAL_RE.search(combined):
        return None
    emails = _extract_emails(combined)
    job: dict[str, Any] = {
        "id": f"lipost_{stable_hash(url)}",
        "source": "LinkedIn Posts",
        "title": _clean_title(title_raw, snippet),
        "company": "Publicação no LinkedIn",
        "location": "",
        "modality": detect_modality(combined),
        "description": snippet or title_raw,
        "url": url,
        "posted_at": "",
        "last_checked_at": datetime.now(UTC).isoformat(),
        "check_source": "Busca pública indexada (BYOK)",
    }
    if emails:
        job["contact_emails"] = emails
    return job


def fetch(
    config: dict[str, Any],
    *,
    env: dict[str, str] | None = None,
    state_path: Path | None = None,
) -> list[dict[str, Any]]:
    """Fetch public hiring posts using the user's configured BYOK search API."""
    global LAST_STATS
    provider, api_key = resolve_provider(config, env=env)
    if not provider:
        LAST_STATS = {"status": "skipped", "reason": "no_api_key", "count": 0}
        print("  [LinkedIn Posts] nenhuma chave BYOK configurada (.env); etapa ignorada.")
        return []

    source_cfg = config.get("sources", {}).get("linkedin_posts", {})
    max_queries = int(source_cfg.get("max_queries", 4))
    max_results = int(source_cfg.get("max_results_per_query", 8))
    queries = queries_for_source(config, "linkedin_posts")[:max_queries]
    search_fn = _SEARCH_DISPATCH[provider]

    data_dir = Path(config.get("_data_dir") or (Path.cwd() / "data"))
    resolved_state = state_path or (data_dir / "cache" / "linkedin_posts_state.json")
    prior = read_json(resolved_state, {}) if resolved_state.exists() else {}
    known: dict[str, dict[str, Any]] = dict(prior.get("jobs") or {}) if isinstance(prior, dict) else {}

    errors = 0
    for term in queries:
        full_query = f'site:linkedin.com/posts "{term}" (vaga OR contratando OR estagio)'
        try:
            items = search_fn(full_query, api_key, max_results)
        except Exception as exc:
            errors += 1
            print(f"  [LinkedIn Posts] erro em '{term}' ({provider}): {type(exc).__name__}")
            continue
        for item in items:
            job = to_job(item)
            if job:
                known[job["id"]] = job

    write_json(resolved_state, {"provider": provider, "jobs": known})
    LAST_STATS = {"status": "ok" if not errors else "partial", "provider": provider, "errors": errors, "count": len(known)}
    return list(known.values())
