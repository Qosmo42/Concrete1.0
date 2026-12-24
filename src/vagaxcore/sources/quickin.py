"""Quickin incremental sitemap + Nuxt + JSON-LD collector (zero login)."""
from __future__ import annotations

import html
import json
import re
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import requests

from vagaxcore.core.storage import read_json, write_json

BASE_URL = "https://jobs.quickin.io"
INDEX_URL = f"{BASE_URL}/sitemap.xml"
HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    ),
    "Accept-Language": "pt-BR,pt;q=0.9",
}
MODALITIES = {"on-site": "presencial", "hybrid": "hibrido", "remote": "remoto"}
_ENTRY = re.compile(r"jobs\.quickin\.io/([^/<]+)/jobs/([0-9a-f]{24})</loc>\s*<lastmod>(\d{4}-\d{2}-\d{2})")
_NUXT = re.compile(r'<script[^>]*id="__NUXT_DATA__"[^>]*>(.*?)</script>', re.S)
_LD_JSON = re.compile(r'<script[^>]*application/ld\+json[^>]*>(.*?)</script>', re.S)
_DEMO = re.compile(r"^(?:teste|demo|demonstracao|carreiras|gcareers)\b", re.I)


class Refused(Exception):
    """Remote returned 403/429; halt this run instead of retrying aggressively."""


def _get(url: str) -> str | None:
    response = requests.get(url, headers=HEADERS, timeout=30)
    if response.status_code in (403, 429):
        raise Refused(response.status_code)
    if response.status_code != 200:
        return None
    return response.content.decode("utf-8", "replace")


def parse_index(xml: str) -> list[str]:
    urls = re.findall(r"<loc>(https://jobs\.quickin\.io/sitemaps/[^<]+)</loc>", xml or "")
    return [url for url in urls if not _DEMO.search(url.rsplit("/", 1)[-1])]


def parse_sitemap(xml: str) -> dict[str, tuple[str, str]]:
    return {job_id: (slug, lastmod) for slug, job_id, lastmod in _ENTRY.findall(xml or "")}


def _text(fragment: object) -> str:
    text = re.sub(r"<li[^>]*>", "\n- ", str(fragment or ""))
    text = re.sub(r"<br\s*/?>|</(?:p|div|li|ul|ol|h[1-6])>", "\n", text)
    text = html.unescape(re.sub(r"<[^>]+>", "", text)).replace("\xa0", " ")
    lines = [" ".join(line.split()) for line in text.splitlines()]
    return "\n".join(line for line in lines if line and line != "-")


def _nuxt_job(page: str, job_id: str) -> dict[str, Any]:
    match = _NUXT.search(page)
    if not match:
        return {}
    data = json.loads(match.group(1))
    for node in data:
        if isinstance(node, dict) and "title" in node and "_id" in node and data[node["_id"]] == job_id:
            values = {
                key: data[ref] if isinstance(ref, int) and 0 <= ref < len(data) else None
                for key, ref in node.items()
            }
            return {
                key: value[1] if isinstance(value, list) and len(value) == 2 and value[0] == "Date" else value
                for key, value in values.items()
            }
    return {}


def _job_posting_ld(page: str) -> dict[str, Any]:
    for block in _LD_JSON.findall(page):
        try:
            data = json.loads(block)
        except ValueError:
            continue
        items = (
            data.get("@graph", [])
            if isinstance(data, dict) and "@graph" in data
            else (data if isinstance(data, list) else [data])
        )
        for item in items:
            if isinstance(item, dict) and item.get("@type") == "JobPosting":
                return item
    return {}


def parse_job(page: str, job_id: str, slug: str) -> dict[str, Any] | None:
    """Parse a Quickin vacancy page from embedded Nuxt state and JSON-LD."""
    data = _nuxt_job(page, job_id)
    title = " ".join(str(data.get("title") or "").split())
    if not title or data.get("publicate") not in (None, "published"):
        return None
    modality = MODALITIES.get(str(data.get("workplace_type") or ""), "")
    if data.get("country") not in (None, "", "BR") and modality != "remoto":
        return None
    parts = [_text(data.get("description"))]
    for label, key in (("Requisitos", "requirements"), ("Benefícios", "benefits")):
        section = _text(data.get(key))
        if section:
            parts.append(section if section.lower().startswith(label.lower()[:8]) else f"{label}:\n{section}")
    ld = _job_posting_ld(page)
    org_name = (ld.get("hiringOrganization") or {}).get("name")
    company = str(org_name).strip() if org_name else slug
    url = f"{BASE_URL}/{slug}/jobs/{job_id}"
    created = data.get("created_at")
    created_day = created[:10] if isinstance(created, str) else ""
    ld_posted = str(ld.get("datePosted") or "").strip()
    has_ld_posted = bool(re.match(r"^\d{4}-\d{2}-\d{2}", ld_posted))
    ld_deadline = str(ld.get("validThrough") or "")[:10]

    job: dict[str, Any] = {
        "id": f"quickin_{job_id}",
        "source": "Quickin",
        "title": title,
        "company": company,
        "location": ", ".join(str(data[key]) for key in ("city", "region") if data.get(key)),
        "modality": modality,
        "description": "\n\n".join(part for part in parts if part),
        "url": url,
        "posted_at": ld_posted if has_ld_posted else "",
        "requisition_id": job_id,
        "requisition_source": "Quickin",
        "last_checked_at": datetime.now(UTC).isoformat(),
        "check_source": "Quickin: página da vaga",
        "job_type": (
            "vacancy_type_talent_pool"
            if re.search(r"banco de (?:talentos|curr[ií]culos)", title, re.I)
            else ""
        ),
    }
    if created_day:
        job["created_at"] = created_day
    if has_ld_posted:
        job["publication_evidence"] = {
            "value": ld_posted,
            "basis": "employer_publication",
            "confidence": "medium",
            "source": "Quickin JSON-LD: datePosted",
            "url": url,
        }
    if re.match(r"^\d{4}-\d{2}-\d{2}$", ld_deadline):
        job["deadline"] = ld_deadline
    return job


def _default_state_path(config: dict[str, Any]) -> Path:
    data_dir = Path(config.get("_data_dir") or (Path.cwd() / "data"))
    return data_dir / "cache" / "quickin_state.json"


def _load_state(path: Path) -> dict[str, Any]:
    try:
        state = read_json(path, {})
        return state if isinstance(state, dict) else {}
    except (OSError, ValueError):
        return {}


def fetch(
    config: dict[str, Any],
    *,
    get=_get,
    sleep=time.sleep,
    clock=time.monotonic,
    state_path: Path | None = None,
    now: datetime | None = None,
) -> list[dict[str, Any]]:
    source = config.get("sources", {}).get("quickin", {})
    workers = int(source.get("workers", 3))
    delay = float(source.get("delay_seconds", 0.2))
    budget = float(source.get("time_budget_minutes", 10)) * 60
    now = now or datetime.now(tz=UTC)
    cutoff = (now - timedelta(days=int(source.get("max_age_days", 30)))).date().isoformat()
    resolved_state = state_path or _default_state_path(config)
    started = clock()
    refused: list[object] = []

    def load(url: str) -> str | None:
        if refused or clock() - started > budget:
            return None
        try:
            page = get(url)
        except Refused as error:
            refused.append(error)
            return None
        except requests.RequestException:
            return None
        if delay:
            sleep(delay)
        return page

    index = load(INDEX_URL)
    sitemaps = parse_index(index or "")
    if not sitemaps:
        raise RuntimeError("Quickin: índice de vagas indisponível")

    known = _load_state(resolved_state)
    state: dict[str, Any] = {}
    todo: list[tuple[str, str, str]] = []
    unread = 0
    with ThreadPoolExecutor(max_workers=workers) as pool:
        for url, xml in zip(sitemaps, pool.map(load, sitemaps), strict=False):
            if xml is None:
                unread += 1
                slug = url.rsplit("/", 1)[-1].removesuffix("-jobs.xml")
                state.update({key: value for key, value in known.items() if value.get("slug") == slug})
                continue
            for job_id, (slug, lastmod) in parse_sitemap(xml).items():
                if lastmod < cutoff:
                    continue
                entry = known.get(job_id)
                if entry:
                    state[job_id] = entry
                if not entry or entry.get("lastmod") != lastmod:
                    todo.append((lastmod, slug, job_id))
        todo.sort(reverse=True)
        batch = todo[: int(source.get("max_new_per_run", 4000))]
        pages = pool.map(lambda item: load(f"{BASE_URL}/{item[1]}/jobs/{item[2]}"), batch)
        read = 0
        for (lastmod, slug, job_id), page in zip(batch, pages, strict=False):
            if page is None:
                continue
            read += 1
            try:
                job = parse_job(page, job_id, slug)
            except (ValueError, TypeError, IndexError, KeyError):
                continue
            state[job_id] = {"slug": slug, "lastmod": lastmod, "job": job}

    write_json(resolved_state, state)
    jobs = [entry["job"] for entry in state.values() if isinstance(entry, dict) and entry.get("job")]
    print(
        f"  [Quickin] {len(sitemaps) - unread}/{len(sitemaps)} empresas lidas, "
        f"{read} de {len(todo)} páginas novas, {len(jobs)} vagas abertas"
        + ("; parou: acesso recusado" if refused else "")
    )
    return jobs
