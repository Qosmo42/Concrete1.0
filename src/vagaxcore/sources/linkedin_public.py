"""LinkedIn public guest job search (zero login, zero cookies)."""
from __future__ import annotations

import random
import re
import time
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlsplit

import requests
from bs4 import BeautifulSoup, Comment

from vagaxcore.core.query_catalog import or_groups, queries_for_source
from vagaxcore.core.storage import read_json, write_json

API_URL = "https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search"
DETAIL_URL = "https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/{job_id}"
BRAZIL_GEO_ID = "106057199"
PAGE_SIZE = 10
BLOCKED_STATUSES = frozenset({429, 999})
HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    ),
    "Accept-Language": "pt-BR,pt;q=0.9",
}
LAST_STATS: dict[str, Any] = {}

EMPLOYMENT_TYPES = {
    "tempo integral": "full_time",
    "full-time": "full_time",
    "meio período": "part_time",
    "part-time": "part_time",
    "contrato": "contract",
    "contract": "contract",
    "temporário": "temporary",
    "temporary": "temporary",
    "estágio": "internship",
    "internship": "internship",
}

_OTHER_JOBS = re.compile(
    r"(?:#{1,4}\s*)?\b(?:Vagas semelhantes|Similar jobs|As pessoas tamb[eé]m (?:viram|visualizaram|pesquisaram)|"
    r"People also viewed|Similar searches|Buscas semelhantes|Pesquisas semelhantes|Mais pesquisas|More searches|"
    r"Explorar (?:artigos|conte[uú]do)|Explore (?:collaborative|top content))\b"
)
_PAGE_LINK = re.compile(r"!?\[([^\]]*)\]\([^)]*\)")
_CLOSED = re.compile(
    r"no longer accepting applications|n[aã]o aceita (?:mais )?candidaturas|"
    r"n[aã]o est[aá] mais aceitando candidaturas",
    re.I,
)
_APPLY = re.compile(r"apply-button(?!_)|topcard-apply-modal|apply-link-(?:offsite|onsite)")
_APPLICANTS = re.compile(
    r"\b(?P<over>over|more than|mais de)?\s*(?P<n>\d[\d.,]*)\s+(?:applicants|candidaturas|candidatos)\b",
    re.I,
)
_FIRST_APPLICANTS = re.compile(
    r"among the first (\d+)|(?:um|uma) d[oa]s (?:primeir[oa]s )?(\d+)(?: primeir[oa]s)?",
    re.I,
)
MIN_POSTING_CHARS = 120


class Blocked(Exception):
    """LinkedIn returned 429/999; stop issuing requests for this run."""


def build_searches(config: dict[str, Any], query: str, page: int) -> list[dict[str, Any]]:
    """Configured cities first, followed by country-wide Brazil geoId."""
    source_config = config.get("sources", {}).get("linkedin_public", {})
    common: dict[str, Any] = {"keywords": query, "sortBy": "DD", "start": page * PAGE_SIZE}
    days = source_config.get("posted_within_days")
    if days:
        common["f_TPR"] = f"r{int(days) * 86400}"
    searches = [{**common, "location": place} for place in source_config.get("locations", [])]
    if source_config.get("include_country", True):
        searches.append({**common, "geoId": source_config.get("geo_id", BRAZIL_GEO_ID)})
    return searches


def search_plan(config: dict[str, Any]) -> list[str]:
    size = int(config.get("sources", {}).get("linkedin_public", {}).get("group_size", 1))
    return or_groups(queries_for_source(config, "linkedin_public"), size)


def _text(card, selector: str) -> str:
    el = card.select_one(selector)
    return " ".join(el.get_text(" ", strip=True).split()) if el else ""


def parse_cards(html: str) -> list[dict[str, Any]]:
    """Parse LinkedIn guest search cards without any cookie/session state."""
    jobs: list[dict[str, Any]] = []
    for card in BeautifulSoup(html, "html.parser").select("[data-entity-urn]"):
        job_id = str(card["data-entity-urn"]).rsplit(":", 1)[-1]
        title = _text(card, ".base-search-card__title")
        if not job_id or not title:
            continue
        company = _text(card, ".base-search-card__subtitle")
        location = _text(card, ".job-search-card__location")
        link = card.select_one("a.base-card__full-link")
        time_el = card.select_one("time")
        jobs.append({
            "id": f"linkedin_{job_id}",
            "source": "LinkedIn",
            "title": title,
            "company": company,
            "location": location,
            "modality": "",
            "description": " ".join(part for part in (title, company, location) if part),
            "url": (str(link.get("href") or "") if link else "").split("?")[0],
            "posted_at": str(time_el.get("datetime") or "") if time_el else "",
        })
    return jobs


def _with_provenance(job: dict[str, Any], checked_at: str) -> dict[str, Any]:
    enriched = {
        **job,
        "last_checked_at": checked_at,
        "check_source": "LinkedIn público (guest)",
    }
    if job.get("posted_at"):
        enriched["publication_evidence"] = {
            "value": job["posted_at"],
            "basis": "board_listing",
            "confidence": "low",
            "source": "LinkedIn público: <time datetime>",
            "url": job.get("url", ""),
        }
    return enriched


def clean_page_text(text: str) -> str:
    """Keep only this posting's own text, stripping similar-jobs sections."""
    match = _OTHER_JOBS.search(text or "", MIN_POSTING_CHARS)
    own = text[: match.start()] if match else (text or "")
    return _PAGE_LINK.sub(r"\1", own).strip()


def is_closed(soup: BeautifulSoup) -> bool:
    if soup.select_one(".closed-job__flavor, .closed-job"):
        return True
    card = soup.select_one(".top-card-layout, .topcard")
    return bool(card and _CLOSED.search(card.get_text(" ", strip=True)))


def apply_state(soup: BeautifulSoup) -> str:
    """Return ``open``, ``closed``, ``likely-closed``, or ``unknown``."""
    if is_closed(soup):
        return "closed"
    card = soup.select_one(".top-card-layout, .topcard")
    if card is None:
        return "unknown"
    return "open" if _APPLY.search(str(card)) else "likely-closed"


def parse_applicants(text: str) -> str:
    cleaned = " ".join((text or "").split())
    first = _FIRST_APPLICANTS.search(cleaned)
    if first:
        return f"menos de {first.group(1) or first.group(2)}"
    match = _APPLICANTS.search(cleaned)
    if not match:
        return ""
    number = re.sub(r"\D", "", match.group("n"))
    return f"mais de {number}" if match.group("over") else number


def _unwrap_external_url(raw: str) -> str:
    candidate = str(raw or "").strip().strip("\"' ")
    if not candidate:
        return ""
    parts = urlsplit(candidate)
    host = (parts.hostname or "").lower()
    if host == "linkedin.com" or host.endswith(".linkedin.com"):
        if "/redir/" in parts.path:
            targets = parse_qs(parts.query).get("url") or []
            if targets:
                return _unwrap_external_url(targets[0])
        return ""
    if parts.scheme not in ("http", "https") or "." not in host:
        return ""
    return candidate


def extract_apply_url(soup: BeautifulSoup) -> str:
    code_el = soup.select_one("code#applyUrl")
    if code_el is not None:
        comment = code_el.find(string=lambda text: isinstance(text, Comment))
        raw = str(comment).strip() if comment is not None else code_el.get_text(" ", strip=True)
        resolved = _unwrap_external_url(raw)
        if resolved:
            return resolved
    selector = (
        "a.apply-link-offsite, "
        "a[data-tracking-control-name*='apply-link-offsite'], "
        "a[href*='/redir/redirect']"
    )
    for anchor in soup.select(selector):
        resolved = _unwrap_external_url(str(anchor.get("href") or ""))
        if resolved:
            return resolved
    return ""


def parse_detail(html: str) -> dict[str, Any]:
    soup = BeautifulSoup(html, "html.parser")
    body = soup.select_one(".show-more-less-html__markup, .description__text")
    employment_type = None
    for item in soup.select(".description__job-criteria-item"):
        label = _text(item, ".description__job-criteria-subheader").lower()
        if "tipo de emprego" in label or "employment type" in label:
            value = _text(item, ".description__job-criteria-text").lower()
            employment_type = EMPLOYMENT_TYPES.get(value)
    return {
        "description": " ".join(body.get_text(" ", strip=True).split()) if body else "",
        "employment_type": employment_type,
        "closed": is_closed(soup),
        "apply_state": apply_state(soup),
        "apply_url": extract_apply_url(soup),
        "applicants": parse_applicants(_text(soup, ".num-applicants__caption, .num-applicants__figure")),
    }


def fetch_detail(job_id: str) -> dict[str, Any] | None:
    resp = requests.get(DETAIL_URL.format(job_id=job_id), headers=HEADERS, timeout=20)
    if resp.status_code in BLOCKED_STATUSES:
        raise Blocked(resp.status_code)
    if resp.status_code != 200:
        return None
    detail = parse_detail(resp.text)
    return detail if detail["description"] else None


def _default_state_path(config: dict[str, Any]) -> Path:
    data_dir = Path(config.get("_data_dir") or (Path.cwd() / "data"))
    return data_dir / "cache" / "linkedin_state.json"


def _load_state(path: Path) -> dict[str, Any]:
    try:
        state = read_json(path, {})
        if isinstance(state, dict):
            return {"cursor": int(state.get("cursor", 0)), "jobs": dict(state.get("jobs", {}))}
    except (OSError, ValueError, TypeError):
        pass
    return {"cursor": 0, "jobs": {}}


def _prune(pool: dict[str, dict[str, Any]], days: int, today: datetime) -> dict[str, dict[str, Any]]:
    cutoff = (today - timedelta(days=days)).date().isoformat()
    return {
        job_id: job
        for job_id, job in pool.items()
        if str(job.get("posted_at") or job.get("_seen_at") or "")[:10] >= cutoff
    }


def fetch(
    config: dict[str, Any],
    *,
    get=requests.get,
    sleep=time.sleep,
    clock=time.monotonic,
    state_path: Path | None = None,
    now: datetime | None = None,
) -> list[dict[str, Any]]:
    """Run guest search plan with cursor persistence, random jitter, and 429 backoff."""
    global LAST_STATS
    source_config = config.get("sources", {}).get("linkedin_public", {})
    max_pages = int(source_config.get("max_pages", 3))
    delay = source_config.get("delay_seconds", [3, 7])
    low, high = (delay, delay) if isinstance(delay, (int, float)) else (float(delay[0]), float(delay[1]))
    backoff = float(source_config.get("backoff_seconds", 75))
    max_blocks = int(source_config.get("max_consecutive_blocks", 4))
    budget = float(source_config.get("time_budget_minutes", 15)) * 60
    resolved_state = state_path or _default_state_path(config)
    now = now or datetime.now(tz=UTC)

    queries = search_plan(config)
    places = len(build_searches(config, "", 0))
    plan = [(query, index) for query in queries for index in range(places)]
    state = _load_state(resolved_state)
    pool = _prune(state["jobs"], int(source_config.get("pool_days", 10)), now)
    stats: dict[str, Any] = {
        "planned": len(plan),
        "done": 0,
        "requests": 0,
        "blocks": 0,
        "new": 0,
        "stopped": "",
        "pool": 0,
    }
    LAST_STATS = stats
    if not plan:
        return list(pool.values())

    position = state["cursor"] % len(plan)
    started = clock()
    consecutive = 0
    while stats["done"] < len(plan) and not stats["stopped"]:
        query, place = plan[position]
        page = 0
        while page < max(max_pages, 1):
            if clock() - started > budget:
                stats["stopped"] = "tempo"
                break
            params = build_searches(config, query, page)[place]
            if stats["requests"] or stats["blocks"]:
                sleep(random.uniform(low, high))  # noqa: S311
            try:
                resp = get(API_URL, params=params, headers=HEADERS, timeout=20)
            except Exception as exc:
                print(f"  [LinkedIn público] erro em '{query[:40]}': {type(exc).__name__}")
                break
            if resp.status_code in BLOCKED_STATUSES:
                stats["blocks"] += 1
                consecutive += 1
                if consecutive >= max_blocks:
                    stats["stopped"] = "bloqueio"
                    break
                wait = backoff * consecutive
                if clock() - started + wait > budget:
                    # The search is not done, so the next run starts from it.
                    stats["stopped"] = "tempo"
                    break
                sleep(wait)
                continue
            consecutive = 0
            stats["requests"] += 1
            if resp.status_code != 200:
                break
            cards = parse_cards(resp.text)
            added = 0
            for job in cards:
                if job["id"] not in pool:
                    pool[job["id"]] = {
                        **_with_provenance(job, now.isoformat()),
                        "_seen_at": now.date().isoformat(),
                    }
                    stats["new"] += 1
                    added += 1
            if len(cards) < PAGE_SIZE or added == 0:
                break
            page += 1
        if stats["stopped"]:
            break
        stats["done"] += 1
        position = (position + 1) % len(plan)

    pool = _prune(pool, int(source_config.get("pool_days", 10)), now)
    write_json(resolved_state, {"cursor": position, "jobs": pool})
    stats["pool"] = len(pool)
    print(
        f"  [LinkedIn público] {stats['done']}/{stats['planned']} buscas, "
        f"{stats['requests']} pedidos, {stats['blocks']} bloqueios, "
        f"{stats['new']} vagas novas, {stats['pool']} no acumulado"
    )
    if stats["requests"] == 0:
        raise RuntimeError("LinkedIn público não respondeu a nenhum pedido")
    return [{k: v for k, v in job.items() if not k.startswith("_")} for job in pool.values()]
