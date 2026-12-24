"""ProgramaThor Brazilian tech job board scraper (HTTP first, optional Playwright)."""
from __future__ import annotations

import re
import time
from typing import Any

import requests
from bs4 import BeautifulSoup

from vagaxcore.sources.retry import retry_call

BASE_URL = "https://programathor.com.br"
JOB_PATH_RE = re.compile(r"^/jobs/(\d+)-")
HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    ),
    "Accept-Language": "pt-BR,pt;q=0.9",
}


def _page_url(page_number: int) -> str:
    return f"{BASE_URL}/jobs" if page_number == 1 else f"{BASE_URL}/jobs/page/{page_number}"


def _modality_from_location(location: str) -> str:
    normalized = location.lower()
    if "remoto" in normalized:
        return "remoto"
    if "híbrido" in normalized or "hibrido" in normalized:
        return "hibrido"
    return "presencial" if normalized.strip() else ""


def parse_page(html: str) -> list[dict[str, Any]]:
    """Extract active job cards from a ProgramaThor listing page."""
    soup = BeautifulSoup(html, "html.parser")
    jobs: list[dict[str, Any]] = []
    for card in soup.select('a[href^="/jobs/"]'):
        href = str(card.get("href") or "")
        match = JOB_PATH_RE.match(href)
        if not match:
            continue
        title_el = card.select_one("h3")
        title = title_el.get_text(" ", strip=True) if title_el else ""
        if not title or "vencida" in title.lower():
            continue
        details = [el.get_text(" ", strip=True) for el in card.select(".cell-list-content-icon span")]
        company = details[0] if details else ""
        location = details[1] if len(details) > 1 else ""
        text = card.get_text(" ", strip=True)
        jobs.append({
            "id": f"programathor_{match.group(1)}",
            "source": "ProgramaThor",
            "title": title,
            "company": company,
            "location": location,
            "modality": _modality_from_location(location),
            "description": text[:400],
            "url": f"{BASE_URL}{href}",
            "posted_at": "",
        })
    return jobs


def _append_unseen(page_jobs: list[dict[str, Any]], jobs: list[dict[str, Any]], seen: set[str]) -> int:
    added = 0
    for job in page_jobs:
        if job["url"] not in seen:
            seen.add(job["url"])
            jobs.append(job)
            added += 1
    return added


def fetch(config: dict[str, Any]) -> list[dict[str, Any]]:
    if config.get("_playwright_enabled"):
        return _fetch_playwright(config)
    return _fetch_requests(config)


def _fetch_requests(config: dict[str, Any], *, get=requests.get) -> list[dict[str, Any]]:
    source_config = config.get("sources", {}).get("programathor", {})
    max_pages = int(source_config.get("max_pages", 3))
    delay_seconds = float(source_config.get("delay_seconds", 0.5))
    jobs: list[dict[str, Any]] = []
    seen: set[str] = set()
    page_number = 1

    while max_pages <= 0 or page_number <= max_pages:
        url = _page_url(page_number)
        try:
            def load(url=url):
                resp = get(url, headers=HEADERS, timeout=20)
                resp.raise_for_status()
                return resp

            resp = retry_call(load, "ProgramaThor")
        except Exception as exc:
            print(f"  [ProgramaThor] erro em {url}: {type(exc).__name__}")
            break
        page_jobs = parse_page(resp.text)
        if not page_jobs or _append_unseen(page_jobs, jobs, seen) == 0:
            break
        page_number += 1
        if delay_seconds > 0:
            time.sleep(delay_seconds)
    return jobs


def _fetch_playwright(config: dict[str, Any]) -> list[dict[str, Any]]:
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        return _fetch_requests(config)

    source_config = config.get("sources", {}).get("programathor", {})
    max_pages = int(source_config.get("max_pages", 3))
    delay_seconds = float(source_config.get("delay_seconds", 0.3))
    jobs: list[dict[str, Any]] = []
    seen: set[str] = set()

    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)
        context = browser.new_context(user_agent=HEADERS["User-Agent"], locale="pt-BR")
        page = context.new_page()
        page_number = 1
        while max_pages <= 0 or page_number <= max_pages:
            url = _page_url(page_number)
            try:
                retry_call(
                    lambda u=url: (
                        page.goto(u, wait_until="domcontentloaded", timeout=30000),
                        page.wait_for_selector('a[href^="/jobs/"]', timeout=10000),
                    ),
                    "ProgramaThor",
                )
            except Exception as exc:
                print(f"  [ProgramaThor] erro em {url}: {type(exc).__name__}")
                break
            page_jobs = parse_page(page.content())
            if not page_jobs or _append_unseen(page_jobs, jobs, seen) == 0:
                break
            page_number += 1
            if delay_seconds > 0:
                time.sleep(delay_seconds)
        browser.close()
    return jobs
