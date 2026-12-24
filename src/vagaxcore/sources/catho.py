"""Catho public listing scraper with work_model verification and JSON-LD detail parsing."""
from __future__ import annotations

import json
import re
import time
from datetime import UTC, datetime, timedelta
from typing import Any

import requests
from bs4 import BeautifulSoup

from vagaxcore.core.query_catalog import queries_for_source
from vagaxcore.sources.modality import detect_modality, modality_from_description
from vagaxcore.sources.retry import retry_call, stable_hash

SITE_BASE = "https://www.catho.com.br"
HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,*/*;q=0.9",
    "Accept-Language": "pt-BR,pt;q=0.9",
    "Referer": "https://www.catho.com.br/",
}
WORK_MODEL_PASSES = (
    ("remote", "remoto"),
    ("hybrid", "hibrido"),
    ("presential", "presencial"),
    (None, ""),
)
_LD_JSON = re.compile(r'<script[^>]*application/ld\+json[^>]*>(.*?)</script>', re.S)


def _build_url(query: str, page: int = 1, work_model: str | None = None) -> str:
    params = [f"work_model={work_model}"] if work_model else []
    if page > 1:
        params.append(f"pg={page}")
    base = f"{SITE_BASE}/vagas/{query}/"
    return base + ("?" + "&".join(params) if params else "")


def _parse_date(date_str: str) -> str:
    if not date_str:
        return ""
    today = datetime.now()
    lowered = date_str.strip().lower()
    if "hoje" in lowered:
        return today.strftime("%Y-%m-%d")
    if "ontem" in lowered:
        return (today - timedelta(days=1)).strftime("%Y-%m-%d")
    match = re.search(r"(\d{1,2})/(\d{1,2})", lowered)
    if match:
        day, month = int(match.group(1)), int(match.group(2))
        try:
            dt = datetime(today.year, month, day)
            if dt > today:
                dt = datetime(today.year - 1, month, day)
            return dt.strftime("%Y-%m-%d")
        except ValueError:
            return ""
    return ""


def _parse_cards(soup: BeautifulSoup, search_url: str, modality: str = "") -> list[dict[str, Any]]:
    jobs: list[dict[str, Any]] = []
    for card in soup.select("article.offer"):
        try:
            title_el = card.select_one(".title_offer a")
            if not title_el:
                continue
            title = title_el.get_text(strip=True)
            href = str(title_el.get("href") or "")
            url = SITE_BASE + href if href.startswith("/") else href or search_url
            company_el = card.select_one("p.mb-2 span, .mb-2 .text-12")
            company = company_el.get_text(strip=True) if company_el else ""
            date_el = card.select_one('[class*="pub_"], [class*="tag"]')
            posted_at = _parse_date(date_el.get_text(strip=True) if date_el else "")

            location = ""
            for p_tag in card.select("p"):
                if p_tag.select_one(".i_job_location"):
                    loc_text = p_tag.get_text(" ", strip=True)
                    location = re.sub(r"^\d+\s*vagas?\s*[-–]?\s*", "", loc_text, flags=re.I).strip()
                    break

            id_match = re.search(r"/(\d{6,})(?:/|$|\?)", url)
            job_id = id_match.group(1) if id_match else stable_hash(url)
            card_text = card.get_text("\n", strip=True)
            jobs.append({
                "id": f"catho_{job_id}",
                "source": "Catho",
                "title": title,
                "company": company,
                "location": location,
                "modality": modality or modality_from_description(card_text) or detect_modality(title),
                "description": card.get_text(" ", strip=True)[:400],
                "url": url,
                "posted_at": posted_at,
            })
        except (AttributeError, TypeError, ValueError):
            continue
    return jobs


def work_model_filter_works(get=None) -> bool:
    """Confirm that remote and on-site Catho passes return disjoint job sets."""
    loader = get or (lambda url: requests.get(url, headers=HEADERS, timeout=15).text)
    try:
        remote, onsite = (
            {
                job["id"]
                for job in _parse_cards(
                    BeautifulSoup(loader(_build_url("desenvolvedor", 1, model)), "html.parser"),
                    "",
                )
            }
            for model in ("remote", "presential")
        )
    except Exception:
        return False
    return bool(remote and onsite) and not (remote & onsite)


def _passes() -> tuple[tuple[str | None, str], ...]:
    if work_model_filter_works():
        return WORK_MODEL_PASSES
    print("  [Catho] filtro de modalidade não confirmado; vagas ficam sem modalidade")
    return ((None, ""),)


def fetch(config: dict[str, Any]) -> list[dict[str, Any]]:
    if config.get("_playwright_enabled"):
        return _fetch_playwright(config)
    return _fetch_requests(config)


def _fetch_requests(config: dict[str, Any]) -> list[dict[str, Any]]:
    jobs: list[dict[str, Any]] = []
    seen: set[str] = set()
    max_pages = int(config.get("sources", {}).get("catho", {}).get("max_pages", 3))
    passes = _passes()

    for query in queries_for_source(config, "catho"):
        for work_model, modality in passes:
            page = 1
            while max_pages <= 0 or page <= max_pages:
                url = _build_url(query, page, work_model)
                try:
                    def load_page(url=url):
                        response = requests.get(url, headers=HEADERS, timeout=15)
                        response.raise_for_status()
                        return response

                    resp = retry_call(load_page, "Catho")
                    soup = BeautifulSoup(resp.text, "html.parser")
                except Exception as exc:
                    print(f"  [Catho] erro em '{query}' p{page}: {type(exc).__name__}")
                    break
                cards = _parse_cards(soup, url, modality)
                if not cards:
                    break
                added = 0
                for job in cards:
                    if job["id"] not in seen:
                        seen.add(job["id"])
                        jobs.append(job)
                        added += 1
                if added == 0 or len(cards) < 15:
                    break
                time.sleep(0.8)
                page += 1
        time.sleep(0.3)
    return jobs


def _fetch_playwright(config: dict[str, Any]) -> list[dict[str, Any]]:
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        return _fetch_requests(config)

    jobs: list[dict[str, Any]] = []
    seen: set[str] = set()
    max_pages = int(config.get("sources", {}).get("catho", {}).get("max_pages", 3))
    passes = _passes()

    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)
        context = browser.new_context(user_agent=HEADERS["User-Agent"], locale="pt-BR")
        page = context.new_page()
        for query in queries_for_source(config, "catho"):
            for work_model, modality in passes:
                pg = 1
                while max_pages <= 0 or pg <= max_pages:
                    url = _build_url(query, pg, work_model)
                    try:
                        retry_call(
                            lambda u=url: (
                                page.goto(u, wait_until="domcontentloaded", timeout=30000),
                                page.wait_for_timeout(2000),
                            ),
                            "Catho",
                        )
                    except Exception as exc:
                        print(f"  [Catho] erro em '{query}' p{pg}: {type(exc).__name__}")
                        break
                    cards = _parse_cards(BeautifulSoup(page.content(), "html.parser"), url, modality)
                    if not cards:
                        break
                    added = 0
                    for job in cards:
                        if job["id"] not in seen:
                            seen.add(job["id"])
                            jobs.append(job)
                            added += 1
                    if added == 0 or len(cards) < 15:
                        break
                    time.sleep(0.5)
                    pg += 1
            time.sleep(0.3)
        browser.close()
    return jobs


def parse_detail(page_html: str) -> dict[str, Any] | None:
    """Parse schema.org JSON-LD ``JobPosting`` from a Catho detail page."""
    for match in _LD_JSON.finditer(page_html or ""):
        try:
            data = json.loads(match.group(1))
        except ValueError:
            continue
        if isinstance(data, dict) and data.get("@type") == "JobPosting" and data.get("description"):
            organization = data.get("hiringOrganization") or {}
            detail: dict[str, Any] = {
                "description": str(data["description"]),
                "company": str(organization.get("name") or "") if isinstance(organization, dict) else "",
                "last_checked_at": datetime.now(UTC).isoformat(),
                "check_source": "Catho: página da vaga",
            }
            valid_through = str(data.get("validThrough") or "")[:10]
            if re.match(r"^\d{4}-\d{2}-\d{2}$", valid_through):
                detail["deadline"] = valid_through
            date_posted = str(data.get("datePosted") or "").strip()
            if re.match(r"^\d{4}-\d{2}-\d{2}", date_posted):
                detail["publication_evidence"] = {
                    "value": date_posted,
                    "basis": "board_listing",
                    "confidence": "low",
                    "source": "Catho JSON-LD: datePosted",
                    "url": str(data.get("url") or ""),
                }
            return detail
    return None


def fetch_detail(url: str) -> dict[str, Any] | None:
    resp = requests.get(url, headers=HEADERS, timeout=20)
    if resp.status_code != 200:
        return None
    return parse_detail(resp.text)
