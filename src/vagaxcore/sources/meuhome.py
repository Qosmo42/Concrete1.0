"""MeuHome remote/hybrid job board scraper, filtered by configurable area."""
from __future__ import annotations

import re
import time
from datetime import UTC, datetime, timedelta
from typing import Any

import requests
from bs4 import BeautifulSoup

from vagaxcore.sources.modality import detect_modality
from vagaxcore.sources.retry import retry_call, stable_hash

BASE_URL = "https://www.meuhome.com.br"
HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    ),
    "Accept-Language": "pt-BR,pt;q=0.9",
}
DEFAULT_AREAS = ["Tecnologia"]
_AGE = re.compile(r"^há (?:cerca de |mais de |quase )?(\d+|um|uma) (minuto|hora|dia|semana|m[eê]s)", re.I)
_UNIT_DAYS = {"minuto": 0, "hora": 0, "dia": 1, "semana": 7, "mes": 30, "mês": 30}


def _posted_at(age: str, today: datetime) -> str:
    match = _AGE.match(age.strip())
    if not match:
        return ""
    amount = 1 if match.group(1) in ("um", "uma") else int(match.group(1))
    days = amount * _UNIT_DAYS[match.group(2).lower()]
    return (today - timedelta(days=days)).date().isoformat()


def parse_cards(html: str, area: str, today: datetime | None = None) -> list[dict[str, Any]]:
    today = today or datetime.now(tz=UTC)
    jobs: list[dict[str, Any]] = []
    for card in BeautifulSoup(html, "html.parser").select('a[href^="/vagas/"]'):
        title_el = card.select_one("h3")
        if not title_el:
            continue
        title = " ".join(title_el.get_text(" ", strip=True).split())
        parts = [p for p in card.stripped_strings if p != title and not p.startswith("✨")]
        age_index = next((i for i, p in enumerate(parts) if _AGE.match(p)), None)
        company = parts[age_index - 1] if age_index else ""
        posted_at = _posted_at(parts[age_index], today) if age_index is not None else ""
        after = parts[age_index + 1 :] if age_index is not None else parts
        location = after[1] if after and after[0] == "·" and len(after) > 1 else ""
        text = " ".join(parts)
        modality = detect_modality(text)
        slug = str(card["href"]).split("?")[0]
        jobs.append({
            "id": "meuhome_" + stable_hash(slug),
            "source": "MeuHome",
            "title": title,
            "company": company,
            "location": location or ("Remoto" if modality == "remoto" else ""),
            "modality": modality,
            "description": f"{title}. {text}",
            "url": BASE_URL + slug,
            "posted_at": posted_at,
            "_area": area,
        })
    return jobs


def fetch(config: dict[str, Any]) -> list[dict[str, Any]]:
    source_config = config.get("sources", {}).get("meuhome", {})
    areas = source_config.get("areas") or DEFAULT_AREAS
    limit = int(source_config.get("limit", 100))
    max_pages = int(source_config.get("max_pages", 5))
    jobs: dict[str, dict[str, Any]] = {}
    for area in areas:
        page = 1
        while page <= max_pages:
            params = {"area": area, "limit": limit, "page": page}

            def load(params=params):
                resp = requests.get(f"{BASE_URL}/vagas", params=params, headers=HEADERS, timeout=20)
                resp.raise_for_status()
                return resp

            try:
                resp = retry_call(load, "MeuHome")
            except Exception as exc:
                print(f"  [MeuHome] erro em '{area}' p{page}: {type(exc).__name__}")
                break
            cards = parse_cards(resp.text, area)
            new = [job for job in cards if job["id"] not in jobs]
            for job in new:
                job.pop("_area", None)
                jobs[job["id"]] = job
            if not new or len(cards) < limit:
                break
            page += 1
            time.sleep(1)
    print(f"  [MeuHome] {len(jobs)} vagas em {', '.join(areas)}")
    return list(jobs.values())
