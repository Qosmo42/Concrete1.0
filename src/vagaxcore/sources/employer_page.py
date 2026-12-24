"""Work model and publication provenance extracted from the employer's own page.

Only three trusted locations are inspected: recruiting system structured fields,
schema.org JSON-LD ``JobPosting``, and the header immediately following the title.
Date promotion is fail-closed: only known ATS hosts or hosts matching the
employer name can elevate publication evidence to medium/high confidence.
"""
from __future__ import annotations

import html
import ipaddress
import json
import re
import socket
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any
from urllib.parse import urljoin, urlsplit

import requests

from vagaxcore.core.storage import read_json, write_json
from vagaxcore.sources.modality import detect_modality, modality_from_description

CACHE_DAYS = 30
MAX_BYTES = 2_000_000
HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    ),
    "Accept-Language": "pt-BR,pt;q=0.9",
}

BOARD_HOSTS = (
    "indeed.com",
    "glassdoor.com",
    "glassdoor.com.br",
    "linkedin.com",
    "catho.com.br",
    "jobbol.com.br",
    "vagas.com.br",
    "infojobs.com.br",
    "trabalhabrasil.com.br",
    "bne.com.br",
    "jooble.org",
    "adzuna.com.br",
    "empregos.com.br",
    "talent.com",
    "cadernonacional.com.br",
    "guiasaoroque.com.br",
)

KNOWN_ATS_HOSTS = (
    "gupy.io",
    "gupy.com.br",
    "solides.com.br",
    "quickin.io",
    "greenhouse.io",
    "ashbyhq.com",
    "lever.co",
    "eightfold.ai",
    "rhgestor.com.br",
    "compleo.app",
    "myworkdayjobs.com",
    "workday.com",
    "inhire.app",
    "inhire.com.br",
    "pandape.com.br",
    "mindsight.com.br",
    "smartrecruiters.com",
    "abler.in",
    "abler.com.br",
    "jobconvo.com",
    "empregare.com",
    "kenoby.com",
    "recrut.ai",
    "breezy.hr",
    "icims.com",
    "taleo.net",
    "successfactors.com",
    "successfactors.eu",
    "oraclecloud.com",
    "bamboohr.com",
    "workable.com",
    "recruitee.com",
    "teamtailor.com",
    "pinpointhq.com",
)

_HIDDEN_COMPANIES = frozenset({
    "",
    "confidencial",
    "empresa confidencial",
    "nao informada",
    "empresa nao informada",
    "sigilosa",
})
_COMPANY_STOP_WORDS = frozenset({
    "ltda", "sa", "eireli", "me", "epp", "brasil", "brazil", "grupo", "group",
    "cia", "companhia", "industria", "comercio", "servicos", "solucoes",
    "engenharia", "tecnologia", "sistemas",
    "do", "da", "de", "dos", "das", "em", "e", "the", "inc", "corp", "llc", "limited",
})
_HOST_GENERIC_LABELS = frozenset({
    "www", "jobs", "job", "careers", "career", "carreiras", "vagas", "trabalheconosco",
    "talents", "talentos", "rh", "portal", "app", "com", "br", "net", "org", "io",
    "co", "ai", "gov", "edu",
})

_NEXT_DATA_RE = re.compile(r'<script[^>]*id="__NEXT_DATA__"[^>]*>(.*?)</script>', re.S)
_FIRST_PUBLISHED_RE = re.compile(r'"first_published"\s*:\s*"(\d{4}-\d{2}-\d{2}[^"]*)"')
_UPDATED_AT_RE = re.compile(r'"updated(?:_at|At)"\s*:\s*"(\d{4}-\d{2}-\d{2}[^"]*)"')
_ISO_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}")
HEADER_CHARS = 220

FIELDS = (
    ("gupy.io", re.compile(r'"workplaceType"\s*:\s*"([\w-]+)"')),
    ("solides.com.br", re.compile(r'"jobType"\s*:\s*"([\w-]+)"')),
    ("mindsight.com.br", re.compile(r'"work_model"\s*:\s*"([\w-]+)"')),
    ("smartrecruiters.com", re.compile(r'workplaceType="([\w-]+)"')),
    ("abler.in", re.compile(r'workTypes:\[\{id:"([\w-]+)"')),
    ("abler.com.br", re.compile(r'workTypes:\[\{id:"([\w-]+)"')),
    ("", re.compile(r'"work_location_option"\s*:\s*"([\w-]+)"')),
)
VALUES = {
    "on-site": "presencial",
    "onsite": "presencial",
    "presencial": "presencial",
    "in_person": "presencial",
    "on_site": "presencial",
    "hybrid": "hibrido",
    "hibrido": "hibrido",
    "remote": "remoto",
    "remoto": "remoto",
}


def _on(host: str, domain: str) -> bool:
    return host == domain or host.endswith("." + domain)


def _fold_ascii(text: str) -> str:
    return "".join(
        ch for ch in unicodedata.normalize("NFKD", str(text or ""))
        if not unicodedata.combining(ch)
    ).lower()


def _is_known_ats(host: str) -> bool:
    return any(_on(host, ats) for ats in KNOWN_ATS_HOSTS)


def _host_matches_company(host: str, company: str) -> bool:
    norm_company = " ".join(_fold_ascii(company).split())
    if norm_company in _HIDDEN_COMPANIES:
        return False
    tokens = [
        tok for tok in re.findall(r"[a-z0-9]+", norm_company)
        if tok not in _COMPANY_STOP_WORDS and len(tok) >= 3
    ]
    if not tokens:
        return False
    labels = [
        lbl for lbl in _fold_ascii(host).split(".")
        if lbl and lbl not in _HOST_GENERIC_LABELS
    ]
    if not labels:
        return False
    joined = "".join(tokens)
    for lbl in labels:
        if lbl == joined or any(tok == lbl for tok in tokens):
            return True
        if any(len(tok) >= 5 and tok in lbl for tok in tokens):
            return True
    return False


def _is_disallowed_ip(raw_ip: str) -> bool:
    """Return True when ``raw_ip`` is not a globally routable public IP address."""
    try:
        ip = ipaddress.ip_address(raw_ip.strip("[]"))
    except ValueError:
        return True
    return (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
    )


def _is_disallowed_host(host: str) -> bool:
    """Block loopback, private, link-local, multicast, reserved, and local-only hosts (SSRF defense)."""
    clean = host.strip().lower().rstrip(".")
    if not clean:
        return True
    if clean == "localhost" or clean.endswith((".localhost", ".local", ".internal")):
        return True
    try:
        ipaddress.ip_address(clean.strip("[]"))
    except ValueError:
        return False
    return _is_disallowed_ip(clean)


def _resolves_to_public_ip(host: str, resolver=socket.getaddrinfo) -> bool:
    """Fail-closed DNS check ensuring all resolved addresses for ``host`` are public IPs."""
    clean = host.strip().lower().rstrip(".").strip("[]")
    if not clean:
        return False
    try:
        infos = resolver(clean, None)
    except OSError:
        return False
    if not infos:
        return False
    for info in infos:
        sockaddr = info[4] if len(info) > 4 else ()
        if not sockaddr:
            return False
        raw_ip = str(sockaddr[0])
        if _is_disallowed_ip(raw_ip):
            return False
    return True


def is_employer_url(url: str) -> bool:
    """Return True for valid public http(s) URLs that are not known aggregator boards."""
    parts = urlsplit(str(url or ""))
    host = (parts.hostname or "").lower()
    if parts.scheme not in ("http", "https") or _is_disallowed_host(host):
        return False
    return "." in host and not any(_on(host, b) for b in BOARD_HOSTS)


def is_trusted_date_host(host: str, company: str = "") -> bool:
    """Fail-closed check: only known ATS domains or matching employer domains qualify."""
    clean_host = str(host or "").strip().lower()
    if not clean_host or any(_on(clean_host, board) for board in BOARD_HOSTS):
        return False
    return _is_known_ats(clean_host) or _host_matches_company(clean_host, company)


def _gupy_next_job(page: str) -> dict[str, Any]:
    match = _NEXT_DATA_RE.search(page or "")
    if not match:
        return {}
    try:
        job = json.loads(match.group(1)).get("props", {}).get("pageProps", {}).get("job")
        return job if isinstance(job, dict) else {}
    except (ValueError, TypeError, AttributeError):
        return {}


def _plain(text: str) -> str:
    return "".join(
        (unicodedata.normalize("NFD", char)[0] if char.isalpha() else char).lower()[:1] or char
        for char in text
    )


def _header_modality(page: str, title: str) -> str:
    body = re.sub(r"<(script|style|noscript)\b.*?</\1>", " ", page, flags=re.S | re.I)
    text = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", body)))
    title = re.sub(r"\s+", " ", title).strip()
    if len(title) < 8:
        return ""
    plain, wanted = _plain(text), _plain(title)
    found: set[str] = set()
    start = 0
    for _ in range(3):
        at = plain.find(wanted, start)
        if at < 0:
            break
        window = text[at : at + len(title) + HEADER_CHARS]
        window = re.split(
            r"\b(?:Descri[cç][aã]o|Requisitos|Responsabilidades|Benef[ií]cios|"
            r"Sobre (?:a|n[oó]s)|Vagas (?:semelhantes|relacionadas)|Outras vagas)\b",
            window[len(title) :],
        )[0]
        found.add(detect_modality(title + window))
        start = at + len(title)
    found.discard("")
    return found.pop() if len(found) == 1 else ""


def _extract_jsonld_job_postings(page: str) -> list[dict[str, Any]]:
    postings: list[dict[str, Any]] = []
    for block in re.findall(r"<script[^>]*ld\+json[^>]*>(.*?)</script>", page, re.S | re.I):
        try:
            data = json.loads(block, strict=False)
        except ValueError:
            continue
        items = (
            data.get("@graph", [])
            if isinstance(data, dict) and "@graph" in data
            else (data if isinstance(data, list) else [data])
        )
        for item in items:
            if isinstance(item, dict) and item.get("@type") == "JobPosting":
                postings.append(item)
    return postings


def _extract_identifier(item: dict[str, Any]) -> str:
    raw = item.get("identifier")
    if isinstance(raw, dict):
        raw = raw.get("value")
    if raw is None or isinstance(raw, (list, dict, bool)):
        return ""
    value = str(raw).strip()
    return value if 1 <= len(value) <= 80 else ""


def _read_modality(page: str, url: str, title: str, postings: list[dict[str, Any]]) -> str:
    host = (urlsplit(url).hostname or "").lower()
    flat = page.replace('\\"', '"').replace("&#34;", '"').replace("&quot;", '"')
    for domain, field in FIELDS:
        if _on(host, domain) if domain else field.search(flat):
            values = {VALUES.get(v.lower(), "") for v in field.findall(flat)}
            values.discard("")
            return values.pop() if len(values) == 1 else ""
    modality = _header_modality(page, title)
    if modality:
        return modality
    for item in postings:
        stated = modality_from_description(html.unescape(str(item.get("description") or "")))
        if stated:
            return stated
        if "TELECOMMUTE" in str(item.get("jobLocationType") or ""):
            return "remoto"
    return ""


def read_page_metadata(page: str, url: str, title: str, company: str = "") -> dict[str, str]:
    """Extract modality and fail-closed publication provenance from an HTML page."""
    host = (urlsplit(url).hostname or "").lower()
    postings = _extract_jsonld_job_postings(page)
    flat = page.replace('\\"', '"').replace("&#34;", '"').replace("&quot;", '"')
    trusted_host = is_trusted_date_host(host, company)
    meta: dict[str, str] = {
        "modality": _read_modality(page, url, title, postings),
        "date_posted": "",
        "date_basis": "",
        "date_confidence": "",
        "date_source": "",
        "valid_through": "",
        "requisition_id": "",
        "requisition_source": "",
        "updated_at": "",
    }
    first_pub = _FIRST_PUBLISHED_RE.search(flat)
    if first_pub:
        meta["date_posted"] = first_pub.group(1)
        meta["date_basis"] = "first_publication" if trusted_host else "third_party_jsonld"
        meta["date_confidence"] = "high" if trusted_host else "low"
        meta["date_source"] = (
            f"ATS ({host}): first_published"
            if trusted_host
            else f"Terceiro não verificado ({host}): first_published"
        )
    updated = _UPDATED_AT_RE.search(flat)
    if updated:
        meta["updated_at"] = updated.group(1)

    if _on(host, "gupy.io"):
        gupy_job = _gupy_next_job(page)
        published = str(gupy_job.get("publishedDate") or "").strip()
        if published and _ISO_DATE_RE.match(published) and not meta["date_posted"]:
            meta["date_posted"] = published
            meta["date_basis"] = "employer_publication"
            meta["date_confidence"] = "medium"
            meta["date_source"] = "Página do empregador (Gupy __NEXT_DATA__): publishedDate"
        deadline = str(gupy_job.get("applicationDeadline") or "")[:10]
        if re.match(r"^\d{4}-\d{2}-\d{2}$", deadline) and not meta["valid_through"]:
            meta["valid_through"] = deadline
        updated_gupy = str(gupy_job.get("updatedAt") or "").strip()
        if updated_gupy and not meta["updated_at"]:
            meta["updated_at"] = updated_gupy
        gupy_id = str(gupy_job.get("id") or "").strip()
        if gupy_id and not meta["requisition_id"]:
            meta["requisition_id"] = gupy_id
            meta["requisition_source"] = "Gupy"

    for item in postings:
        if not meta["date_posted"]:
            posted = str(item.get("datePosted") or "").strip()
            if _ISO_DATE_RE.match(posted):
                meta["date_posted"] = posted
                meta["date_basis"] = "employer_publication" if trusted_host else "third_party_jsonld"
                meta["date_confidence"] = "medium" if trusted_host else "low"
                meta["date_source"] = (
                    f"Página do empregador (JSON-LD {host}): datePosted"
                    if trusted_host
                    else f"Terceiro não verificado (JSON-LD {host}): datePosted"
                )
        if not meta["valid_through"]:
            valid_through = str(item.get("validThrough") or "")[:10]
            if re.match(r"^\d{4}-\d{2}-\d{2}$", valid_through):
                meta["valid_through"] = valid_through
        if not meta["requisition_id"]:
            ident = _extract_identifier(item)
            if ident:
                meta["requisition_id"] = ident
                if _on(host, "gupy.io"):
                    meta["requisition_source"] = "Gupy"
                elif _on(host, "solides.com.br"):
                    meta["requisition_source"] = "Sólides"
                elif _on(host, "quickin.io"):
                    meta["requisition_source"] = "Quickin"
                else:
                    meta["requisition_source"] = f"JSON-LD ({host})"
    return meta


def read_page(page: str, url: str, title: str) -> str:
    return read_page_metadata(page, url, title)["modality"]


def _fetch(
    url: str,
    *,
    resolver=socket.getaddrinfo,
    http_get=requests.get,
    max_redirects: int = 3,
) -> str | None:
    current_url = str(url or "").strip()
    for _ in range(max_redirects + 1):
        if not is_employer_url(current_url):
            return None
        host = (urlsplit(current_url).hostname or "").lower()
        if not _resolves_to_public_ip(host, resolver=resolver):
            return None
        with http_get(
            current_url,
            headers=HEADERS,
            timeout=(5, 10),
            stream=True,
            allow_redirects=False,
        ) as response:
            if response.status_code in (301, 302, 303, 307, 308):
                location = (response.headers.get("Location") or "").strip()
                if not location:
                    return None
                current_url = urljoin(current_url, location)
                continue
            if response.status_code != 200:
                return None
            content = b""
            for chunk in response.iter_content(65536):
                content += chunk
                if len(content) > MAX_BYTES:
                    break
            encoding = response.encoding if response.encoding not in (None, "ISO-8859-1") else "utf-8"
            return content.decode(encoding, "replace")
    return None


def _has_trusted_evidence(job: dict[str, Any]) -> bool:
    ev = job.get("publication_evidence")
    return isinstance(ev, dict) and ev.get("confidence") in {"high", "medium"}


def fill_from_employer(
    jobs: list[dict[str, Any]],
    link_of,
    *,
    cache_path: Path,
    max_pages: int = 400,
    fetch=_fetch,
    workers: int = 8,
    include_unverified_dates: bool = False,
) -> tuple[list[dict[str, Any]], dict[str, int]]:
    """Enrich jobs with employer-page modality and fail-closed JSON-LD provenance."""
    try:
        cache = read_json(cache_path, {})
        if not isinstance(cache, dict):
            cache = {}
    except (OSError, ValueError):
        cache = {}

    now = datetime.now(tz=UTC)
    cutoff = (now - timedelta(days=CACHE_DAYS)).isoformat()
    cache = {url: entry for url, entry in cache.items() if isinstance(entry, dict) and entry.get("at", "") >= cutoff}

    links: dict[int, str] = {}
    missing_modality: list[tuple[int, str]] = []
    missing_dates: list[tuple[int, str]] = []
    for index, job in enumerate(jobs):
        url = str(link_of(job) or "")
        if not is_employer_url(url):
            continue
        if not job.get("modality"):
            links[index] = url
            missing_modality.append((index, url))
        elif include_unverified_dates and not _has_trusted_evidence(job):
            links[index] = url
            missing_dates.append((index, url))

    def needs_fetch(index: int, url: str) -> bool:
        entry = cache.get(url)
        if entry is None:
            return True
        if include_unverified_dates and entry.get("meta_version", 1) < 2 and not _has_trusted_evidence(jobs[index]):
            return True
        return False

    todo: dict[str, tuple[str, str]] = {}
    for index, url in missing_modality + missing_dates:
        if needs_fetch(index, url) and url not in todo:
            todo[url] = (str(jobs[index].get("title") or ""), str(jobs[index].get("company") or ""))
    batch = list(todo.items())[:max_pages]
    stats = {
        "cached": sum(url in cache for url in links.values()),
        "opened": len(batch),
        "failed": 0,
        "pending": len(todo) - len(batch),
        "modalities": 0,
        "verified_dates": 0,
    }

    def read(entry):
        url, (title, company) = entry
        try:
            page = fetch(url)
        except Exception:
            page = None
        return url, None if page is None else read_page_metadata(page, url, title, company=company)

    if batch:
        with ThreadPoolExecutor(workers) as pool:
            for url, meta in pool.map(read, batch):
                if meta is None:
                    stats["failed"] += 1
                else:
                    cache[url] = {**meta, "meta_version": 2, "at": now.isoformat()}
        write_json(cache_path, cache)

    result = list(jobs)
    for index, url in links.items():
        entry = cache.get(url)
        if not entry:
            continue
        host = (urlsplit(url).hostname or "").lower()
        company = str(jobs[index].get("company") or "")
        trusted_host = is_trusted_date_host(host, company)
        updates: dict[str, Any] = {}
        if entry.get("modality") and not jobs[index].get("modality"):
            updates["modality_employer"] = entry["modality"]
            stats["modalities"] += 1
        if entry.get("date_posted") and not _has_trusted_evidence(jobs[index]):
            if trusted_host:
                date_basis = entry.get("date_basis") or "employer_publication"
                date_conf = entry.get("date_confidence") or "medium"
                date_source = entry.get("date_source") or f"Página do empregador ({host})"
                if date_basis == "third_party_jsonld":
                    date_basis = "employer_publication"
                    date_conf = "medium"
                    date_source = f"Página do empregador (JSON-LD {host}): datePosted"
                updates["posted_at"] = entry["date_posted"]
                updates["publication_evidence"] = {
                    "value": entry["date_posted"],
                    "basis": date_basis,
                    "confidence": date_conf,
                    "source": date_source,
                    "url": url,
                }
                if date_conf in {"high", "medium"}:
                    stats["verified_dates"] += 1
            elif not jobs[index].get("publication_evidence"):
                updates["publication_evidence"] = {
                    "value": entry["date_posted"],
                    "basis": "third_party_jsonld",
                    "confidence": "low",
                    "source": f"Terceiro não verificado (JSON-LD {host}): datePosted",
                    "url": url,
                }
        if entry.get("valid_through") and not jobs[index].get("deadline"):
            updates["deadline"] = entry["valid_through"]
        if entry.get("requisition_id") and not jobs[index].get("requisition_id"):
            updates["requisition_id"] = entry["requisition_id"]
            updates["requisition_source"] = entry.get("requisition_source") or f"JSON-LD ({host})"
        if entry.get("updated_at") and not jobs[index].get("updated_at"):
            updates["updated_at"] = entry["updated_at"]
        if entry.get("at") and entry.get("meta_version", 1) >= 2:
            if str(entry["at"]) > str(jobs[index].get("last_checked_at") or ""):
                updates["last_checked_at"] = entry["at"]
                updates["check_source"] = "Página do empregador"
        if updates:
            result[index] = {**jobs[index], **updates}
    return result, stats
