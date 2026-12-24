"""Gupy portal job-search API source (no login, no Playwright required)."""
from __future__ import annotations

import json
import re
import time
from datetime import UTC, datetime
from typing import Any

import requests

from vagaxcore.core.query_catalog import queries_for_source
from vagaxcore.sources.retry import retry_call

API_BASE = "https://portal.gupy.io/api/job-search/jobs"
HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    ),
    "Accept": "application/json, text/plain, */*",
    "Referer": "https://portal.gupy.io/",
    "Origin": "https://portal.gupy.io",
}
WORKPLACE_FILTERS = ("remote", "hybrid", "on-site")

DETAIL_SECTIONS = (
    ("description", "Descrição da vaga"),
    ("responsibilities", "Responsabilidades e atribuições"),
    ("prerequisites", "Requisitos e qualificações"),
    ("relevantExperiences", "Informações adicionais"),
)
_NEXT_DATA = re.compile(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', re.S)


def _build_location(item: dict[str, Any]) -> str:
    parts = [str(item.get("city") or "").strip(), str(item.get("state") or "").strip()]
    return ", ".join(p for p in parts if p)


def _build_url(item: dict[str, Any]) -> str:
    page_url = str(item.get("careerPageUrl") or "").strip()
    job_id = str(item.get("id") or "").strip()
    if page_url and job_id:
        return f"https://{page_url}.gupy.io/job/{job_id}"
    return ""


def _to_job(item: dict[str, Any]) -> dict[str, Any]:
    url = str(item.get("jobUrl") or "") or _build_url(item)
    published = str(item.get("publishedDate") or "").strip()
    updated = str(item.get("updatedAt") or "").strip()
    raw_id = str(item.get("id") or "").strip()
    job: dict[str, Any] = {
        "id": f"gupy_{raw_id}",
        "source": "Gupy",
        "title": str(item.get("name") or "").strip(),
        "company": str(item.get("careerPageName") or "").strip(),
        "location": _build_location(item),
        "modality": str(item.get("workplaceType") or ""),
        "description": str(item.get("description") or "")[:8000],
        "url": url,
        "posted_at": published,
        "last_checked_at": datetime.now(UTC).isoformat(),
        "check_source": "Gupy API: anúncio retornado na busca",
        "deadline": str(item.get("applicationDeadline") or "")[:10],
        "pwd": bool(item.get("disabilities")),
        "job_type": str(item.get("type") or ""),
    }
    if updated:
        job["updated_at"] = updated
    if raw_id:
        job["requisition_id"] = raw_id
        job["requisition_source"] = "Gupy"
    if published:
        job["publication_evidence"] = {
            "value": published,
            "basis": "employer_publication",
            "confidence": "medium",
            "source": "Gupy API: publishedDate",
            "url": url,
        }
    return job


def fetch(
    config: dict[str, Any],
    *,
    get=requests.get,
    sleep=time.sleep,
) -> list[dict[str, Any]]:
    """Fetch matching postings and optional ``type_sweeps`` from Gupy's portal API."""
    jobs: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    source_cfg = config.get("sources", {}).get("gupy", {})
    max_pages = int(source_cfg.get("max_pages", 3))
    limit = 20

    for query in queries_for_source(config, "gupy"):
        for workplace in WORKPLACE_FILTERS:
            page = 0
            while max_pages <= 0 or page < max_pages:
                params = {
                    "jobName": query,
                    "limit": limit,
                    "offset": page * limit,
                    "workplaceType": workplace,
                }
                try:
                    def load_page(params=params):
                        response = get(API_BASE, params=params, headers=HEADERS, timeout=15)
                        response.raise_for_status()
                        return response

                    data = retry_call(load_page, "Gupy").json()
                except Exception as exc:
                    print(f"  [Gupy] erro em '{query}' ({workplace}) p{page + 1}: {type(exc).__name__}")
                    break

                items = data.get("data") or []
                if not items:
                    break
                added = 0
                for item in items:
                    job_id = str(item.get("id") or "")
                    if not job_id or job_id in seen_ids:
                        continue
                    seen_ids.add(job_id)
                    added += 1
                    jobs.append(_to_job(item))

                total = int((data.get("pagination") or {}).get("total") or 0)
                if added == 0 or (total > 0 and (page + 1) * limit >= total):
                    break
                sleep(0.5)
                page += 1
        sleep(0.3)

    for job_type in source_cfg.get("type_sweeps") or []:
        offset = 0
        sweep_pages = 0
        while max_pages <= 0 or sweep_pages < max_pages:
            params = {"type": job_type, "limit": limit, "offset": offset}
            try:
                def load_sweep(params=params):
                    response = get(API_BASE, params=params, headers=HEADERS, timeout=15)
                    response.raise_for_status()
                    return response

                data = retry_call(load_sweep, "Gupy").json()
            except Exception as exc:
                print(f"  [Gupy] erro na varredura de {job_type}: {type(exc).__name__}")
                break
            items = data.get("data") or []
            for item in items:
                job_id = str(item.get("id") or "")
                if job_id and job_id not in seen_ids:
                    seen_ids.add(job_id)
                    jobs.append(_to_job(item))
            offset += limit
            sweep_pages += 1
            total = int((data.get("pagination") or {}).get("total") or 0)
            if not items or (total > 0 and offset >= total):
                break
            sleep(0.5)

    return jobs


def parse_detail(page_html: str) -> dict[str, Any] | None:
    """Parse structured sections and provenance from a Gupy posting page."""
    match = _NEXT_DATA.search(page_html or "")
    if not match:
        return None
    job = json.loads(match.group(1)).get("props", {}).get("pageProps", {}).get("job") or {}
    parts = [
        f"<h3>{title}</h3>{job[key]}"
        for key, title in DETAIL_SECTIONS
        if (job.get(key) or "").strip()
    ]
    if not parts:
        return None
    result: dict[str, Any] = {
        "description": "".join(parts),
        "about": (job.get("careerPage") or {}).get("about") or "",
    }
    if job.get("publishedDate"):
        result["published_date"] = str(job["publishedDate"]).strip()
    if job.get("updatedAt"):
        result["updated_at"] = str(job["updatedAt"]).strip()
    if job.get("applicationDeadline"):
        result["deadline"] = str(job["applicationDeadline"])[:10]
    if job.get("id"):
        result["requisition_id"] = str(job["id"]).strip()
        result["requisition_source"] = "Gupy"
    return result


def fetch_detail(url: str) -> dict[str, Any] | None:
    resp = requests.get(url, headers={"User-Agent": HEADERS["User-Agent"]}, timeout=20)
    if resp.status_code != 200:
        return None
    return parse_detail(resp.text)
