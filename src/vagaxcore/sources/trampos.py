"""Trampos.co startup/tech job board scraper (noscript HTTP fallback + optional Playwright)."""
from __future__ import annotations

import re
import time
from typing import Any

import requests

from vagaxcore.core.query_catalog import queries_for_source
from vagaxcore.sources.retry import retry_call, stable_hash

BASE_URL = "https://trampos.co/oportunidades"
HEADERS = {
    "User-Agent": "Mozilla/5.0 (X11; Linux x86_64; rv:120.0) Gecko/20100101 Firefox/120.0",
    "Accept-Language": "pt-BR,pt;q=0.9",
}


def fetch(config: dict[str, Any]) -> list[dict[str, Any]]:
    if config.get("_playwright_enabled"):
        return _fetch_playwright(config)
    return _fetch_noscript(config)


def _fetch_noscript(config: dict[str, Any]) -> list[dict[str, Any]]:
    jobs: list[dict[str, Any]] = []
    seen: set[str] = set()

    for query in queries_for_source(config, "trampos"):
        url = f"{BASE_URL}?q={query}&remote=true"
        try:
            def load_page(url=url):
                response = requests.get(url, headers=HEADERS, timeout=15)
                response.raise_for_status()
                return response

            html = retry_call(load_page, "Trampos").text
        except Exception as exc:
            print(f"  [Trampos] erro em '{query}': {type(exc).__name__}")
            continue

        for ns in re.findall(r"<noscript>(.*?)</noscript>", html, re.DOTALL):
            titles = re.findall(r"<h4[^>]*>.*?<span[^>]*>[^<]*</span>\s*(.*?)</h4>", ns, re.DOTALL)
            titles += re.findall(r"<h4[^>]*>(.*?)</h4>", ns, re.DOTALL)
            locations = re.findall(r"<p[^>]*><i[^>]*></i>\s*(.*?)</p>", ns, re.DOTALL)

            for i, raw_title in enumerate(titles):
                title = re.sub(r"<[^>]+>", "", raw_title).strip()
                if not title or title in seen:
                    continue
                seen.add(title)
                loc_raw = locations[i] if i < len(locations) else ""
                location = re.sub(r"<[^>]+>", "", loc_raw).strip()
                company = ""
                if " - " in location:
                    location, company = (part.strip() for part in location.split(" - ", 1))
                jobs.append({
                    "id": f"trampos_{stable_hash(title + '|' + company)}",
                    "source": "Trampos.co",
                    "title": title,
                    "company": company,
                    "location": location,
                    "modality": "remoto" if "remoto" in (location + title).lower() else "",
                    "description": f"{title} ({location})",
                    "url": url,
                    "posted_at": "",
                })
        time.sleep(0.8)
    return jobs


def _fetch_playwright(config: dict[str, Any]) -> list[dict[str, Any]]:
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        return _fetch_noscript(config)

    jobs: list[dict[str, Any]] = []
    seen: set[str] = set()
    max_pages = int(config.get("sources", {}).get("trampos", {}).get("max_pages", 3))

    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)
        page = browser.new_page(user_agent=HEADERS["User-Agent"])
        for query in queries_for_source(config, "trampos"):
            url = f"{BASE_URL}?q={query}&remote=true"
            try:
                retry_call(
                    lambda u=url: (
                        page.goto(u, wait_until="networkidle", timeout=30000),
                        page.wait_for_timeout(2500),
                    ),
                    "Trampos",
                )
            except Exception as exc:
                print(f"  [Trampos] erro em '{query}': {type(exc).__name__}")
                continue

            page_number = 1
            while max_pages <= 0 or page_number <= max_pages:
                cards = page.query_selector_all('a[href^="/oportunidades/"]')
                found_new = False
                for card in cards:
                    try:
                        href = card.get_attribute("href") or ""
                        if href and not href.startswith("http"):
                            href = "https://trampos.co" + href
                        if not href or href in seen:
                            continue
                        seen.add(href)
                        found_new = True
                        title_el = card.query_selector("h2, h3, [class*='title']")
                        company_el = card.query_selector("[class*='company'], [class*='organization']")
                        location_el = card.query_selector("[class*='location'], [class*='city']")
                        text = card.inner_text()
                        title = title_el.inner_text().strip() if title_el else text[:60]
                        if not title or len(title) < 5:
                            continue
                        jobs.append({
                            "id": f"trampos_{stable_hash(href)}",
                            "source": "Trampos.co",
                            "title": title,
                            "company": company_el.inner_text().strip() if company_el else "",
                            "location": location_el.inner_text().strip() if location_el else "",
                            "modality": "remoto" if "remoto" in text.lower() else "",
                            "description": text[:400],
                            "url": href,
                            "posted_at": "",
                        })
                    except (AttributeError, TypeError, ValueError, RuntimeError):
                        continue
                if not found_new or (max_pages > 0 and page_number >= max_pages):
                    break
                load_more = page.get_by_text("Mostre-me mais vagas!", exact=True)
                if load_more.count() == 0:
                    break
                try:
                    retry_call(lambda btn=load_more: btn.click(timeout=10000), "Trampos")
                    page.wait_for_timeout(1000)
                except Exception:
                    break
                page_number += 1
        browser.close()
    return jobs
