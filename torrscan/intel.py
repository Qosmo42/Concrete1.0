"""Inteligência opcional: auditoria de trackers e VirusTotal sob demanda."""

from __future__ import annotations

import contextlib
import ipaddress
import json
import os
import re
import tempfile
import time
from collections.abc import Callable, Iterable
from pathlib import Path
from urllib.parse import SplitResult, urlsplit

from torrscan.models import (
    Finding,
    IntelReport,
    RiskLevel,
    TorrentMeta,
    VTLookupResult,
)

ALLOWED_TRACKER_SCHEMES = frozenset({"http", "https", "udp"})

TRACKER_INSECURE_HTTP_ATTENUATED_SCORE = 5

TRACKER_RULES: dict[str, tuple[RiskLevel, int]] = {
    "TRACKER_INSECURE_HTTP": ("ATENÇÃO", 15),
    "TRACKER_IP_LITERAL": ("ATENÇÃO", 10),
    "TRACKER_PRIVATE_IP": ("ATENÇÃO", 20),
    "TRACKER_PRIVATE_HOST": ("ATENÇÃO", 20),
    "TRACKER_INVALID_URL": ("ATENÇÃO", 25),
    "TRACKER_INVALID_SCHEME": ("ATENÇÃO", 30),
    "TRACKER_DUPLICATE": ("ATENÇÃO", 10),
}

DEFAULT_VT_TIMEOUT = 10.0
DEFAULT_VT_CACHE_TTL = 24 * 60 * 60
VT_API_BASE = "https://www.virustotal.com/api/v3/files/"
VT_CACHE_VERSION = 1
VT_MAX_RESPONSE_BYTES = 2 * 1024 * 1024
VT_MALICIOUS_SCORE = 80
VT_SUSPICIOUS_SCORE = 30

VTHttpGet = Callable[[str, dict[str, str], float], tuple[int, bytes | str]]


def audit_trackers(urls: Iterable[str]) -> tuple[Finding, ...]:
    """Audita URLs de trackers sem qualquer acesso à rede."""
    findings: list[Finding] = []
    seen: dict[str, str] = {}

    materialized = tuple(urls)
    secure_alternative = any(
        _tracker_scheme(url) == "https"
        for url in materialized
        if isinstance(url, str)
    )

    for raw_url in materialized:
        if not isinstance(raw_url, str):
            continue
        url = raw_url.strip()
        if not url:
            findings.append(
                _tracker_finding(
                    "TRACKER_INVALID_URL",
                    "URL de tracker vazia",
                    {"url": raw_url},
                )
            )
            continue

        try:
            parts = urlsplit(url)
            port = parts.port
        except ValueError:
            findings.append(
                _tracker_finding(
                    "TRACKER_INVALID_URL",
                    f"URL de tracker inválida: {url}",
                    {"url": url},
                )
            )
            continue

        scheme = parts.scheme.lower()
        host = parts.hostname
        if not scheme or not host:
            findings.append(
                _tracker_finding(
                    "TRACKER_INVALID_URL",
                    f"URL de tracker inválida: {url}",
                    {"url": url, "scheme": scheme, "host": host},
                )
            )
            continue

        if scheme == "http":
            score = (
                TRACKER_INSECURE_HTTP_ATTENUATED_SCORE
                if secure_alternative
                else TRACKER_RULES["TRACKER_INSECURE_HTTP"][1]
            )
            findings.append(
                _tracker_finding(
                    "TRACKER_INSECURE_HTTP",
                    f"tracker usa HTTP sem TLS: {url}",
                    {"url": url, "scheme": scheme, "host": host},
                    score=score,
                )
            )

        if scheme not in ALLOWED_TRACKER_SCHEMES:
            findings.append(
                _tracker_finding(
                    "TRACKER_INVALID_SCHEME",
                    f"tracker com esquema inválido: {scheme}",
                    {"url": url, "scheme": scheme},
                )
            )

        findings.extend(_host_findings(url, host))

        normalized = _normalize_tracker_url(parts, scheme, port)
        previous = seen.get(normalized)
        if previous is not None:
            findings.append(
                _tracker_finding(
                    "TRACKER_DUPLICATE",
                    f"tracker duplicado: {url} (já declarado como {previous})",
                    {
                        "url": url,
                        "duplicate_of": previous,
                        "normalized": normalized,
                    },
                )
            )
        else:
            seen[normalized] = url

    return tuple(findings)


def _tracker_finding(
    code: str,
    message: str,
    details: dict[str, object],
    *,
    score: int | None = None,
) -> Finding:
    risk_level, default_score = TRACKER_RULES[code]
    return Finding(
        code=code,
        message=message,
        risk_level=risk_level,
        score=default_score if score is None else score,
        file_path=None,
        details=details,
    )


def _tracker_scheme(url: str) -> str:
    try:
        return urlsplit(url.strip()).scheme.lower()
    except ValueError:
        return ""


def _host_findings(url: str, host: str) -> list[Finding]:
    findings: list[Finding] = []
    normalized_host = host.rstrip(".").lower()

    if normalized_host == "localhost" or normalized_host.endswith(".localhost"):
        findings.append(
            _tracker_finding(
                "TRACKER_PRIVATE_HOST",
                f"tracker usa host privado/local: {host}",
                {"url": url, "host": host},
            )
        )
        return findings

    try:
        ip = ipaddress.ip_address(normalized_host)
    except ValueError:
        return findings

    findings.append(
        _tracker_finding(
            "TRACKER_IP_LITERAL",
            f"tracker usa IP literal: {host}",
            {"url": url, "host": host},
        )
    )

    mapped = getattr(ip, "ipv4_mapped", None)
    effective = mapped if mapped is not None else ip
    if not effective.is_global:
        findings.append(
            _tracker_finding(
                "TRACKER_PRIVATE_IP",
                f"tracker usa IP privado/reservado: {host}",
                {"url": url, "host": host},
            )
        )
    return findings


def _normalize_tracker_url(parts: SplitResult, scheme: str, port: int | None) -> str:
    host = parts.hostname or ""
    host_part = f"[{host}]" if ":" in host and not host.startswith("[") else host
    if port is not None:
        host_part = f"{host_part}:{port}"
    path = parts.path.rstrip("/")
    query = f"?{parts.query}" if parts.query else ""
    return f"{scheme}://{host_part}{path}{query}"


def default_cache_path() -> Path:
    """Retorna o caminho padrão do cache local do VirusTotal."""
    override = os.environ.get("TORRSCAN_CACHE_DIR")
    if override:
        return Path(override) / "vt_cache.json"
    if os.name == "nt":
        base = os.environ.get("LOCALAPPDATA") or os.environ.get("APPDATA")
        if base:
            return Path(base) / "torrscan" / "vt_cache.json"
    xdg = os.environ.get("XDG_CACHE_HOME")
    if xdg:
        return Path(xdg) / "torrscan" / "vt_cache.json"
    return Path.home() / ".cache" / "torrscan" / "vt_cache.json"


def query_virustotal(
    meta: TorrentMeta,
    *,
    api_key: str | None = None,
    timeout: float = DEFAULT_VT_TIMEOUT,
    cache_path: str | Path | None = None,
    cache_ttl: int = DEFAULT_VT_CACHE_TTL,
    now: float | None = None,
    http_get: VTHttpGet | None = None,
) -> tuple[tuple[Finding, ...], IntelReport]:
    """Consulta apenas hashes no VirusTotal (nunca envia o arquivo .torrent)."""
    key = (os.environ.get("VT_API_KEY", "") if api_key is None else api_key).strip()
    if not key:
        return (), IntelReport(
            vt_enabled=True,
            vt_status="missing_key",
            warnings=("VT_API_KEY não definida; consulta ao VirusTotal ignorada",),
        )

    queries, warnings = _build_vt_queries(meta)
    if not queries:
        return (), IntelReport(
            vt_enabled=True,
            vt_status="no_hashes",
            warnings=tuple(warnings),
        )

    current_time = time.time() if now is None else now
    fetcher = http_get if http_get is not None else _urllib_http_get
    path = Path(cache_path) if cache_path is not None else default_cache_path()
    use_cache = cache_ttl > 0
    entries = _load_cache(path) if use_cache else {}

    findings: list[Finding] = []
    lookups: list[VTLookupResult] = []
    cache_dirty = False

    for hash_value, hash_kind in queries:
        cached_result = (
            _cached_lookup(hash_value, hash_kind, entries, current_time, cache_ttl)
            if use_cache
            else None
        )
        if cached_result is not None:
            lookups.append(cached_result)
            findings.extend(_findings_for_lookup(cached_result))
            continue

        result = _fetch_lookup(hash_value, hash_kind, key, timeout, fetcher)
        lookups.append(result)
        if result.status in {"found", "not_found"}:
            findings.extend(_findings_for_lookup(result))
            if use_cache:
                entries[hash_value] = _cache_entry_from_result(result, current_time)
                cache_dirty = True
        elif result.message:
            warnings.append(result.message)

    if cache_dirty and use_cache:
        try:
            _save_cache(path, entries)
        except OSError as exc:
            warnings.append(f"não foi possível salvar o cache do VirusTotal: {exc}")

    statuses = {lookup.status for lookup in lookups}
    if statuses <= {"found", "not_found"}:
        vt_status = "ok"
    elif statuses & {"found", "not_found"}:
        vt_status = "partial"
    else:
        vt_status = "error"

    intel = IntelReport(
        vt_enabled=True,
        vt_status=vt_status,
        lookups=tuple(lookups),
        warnings=tuple(warnings),
    )
    return tuple(findings), intel


def _build_vt_queries(meta: TorrentMeta) -> tuple[list[tuple[str, str]], list[str]]:
    warnings: list[str] = []
    queries: list[tuple[str, str]] = []
    seen: set[str] = set()

    candidates: list[tuple[object, str, int]] = [(meta.info_hash, "sha1", 40)]
    if meta.info_hash_v2:
        candidates.append((meta.info_hash_v2, "sha256", 64))

    for value, hash_kind, length in candidates:
        if not isinstance(value, str):
            warnings.append(f"hash {hash_kind} inválido; consulta ao VirusTotal ignorada")
            continue
        normalized = value.strip().lower()
        if re.fullmatch(rf"[0-9a-f]{{{length}}}", normalized) is None:
            warnings.append(f"hash {hash_kind} inválido; consulta ao VirusTotal ignorada")
            continue
        if normalized in seen:
            continue
        seen.add(normalized)
        queries.append((normalized, hash_kind))
    return queries, warnings


def _fetch_lookup(
    hash_value: str,
    hash_kind: str,
    api_key: str,
    timeout: float,
    fetcher: VTHttpGet,
) -> VTLookupResult:
    import urllib.error

    from torrscan import __version__

    url = f"{VT_API_BASE}{hash_value}"
    headers = {
        "x-apikey": api_key,
        "accept": "application/json",
        "user-agent": f"torrscan/{__version__}",
    }

    try:
        status_code, body = fetcher(url, headers, timeout)
    except urllib.error.HTTPError as exc:
        status_code = int(exc.code)
        body = b""
    except Exception as exc:
        detail = getattr(exc, "reason", exc)
        return _error_lookup(
            hash_value,
            hash_kind,
            f"falha de rede ao consultar VirusTotal ({hash_kind}): {detail}",
        )

    try:
        status = int(status_code)
    except (TypeError, ValueError):
        return _error_lookup(
            hash_value,
            hash_kind,
            f"resposta HTTP inválida do VirusTotal ({hash_kind})",
        )

    if status == 404:
        return VTLookupResult(
            query_hash=hash_value,
            hash_kind=hash_kind,
            status="not_found",
        )
    if status == 429:
        return VTLookupResult(
            query_hash=hash_value,
            hash_kind=hash_kind,
            status="rate_limited",
            message=(
                f"VirusTotal: limite de taxa excedido (429) para {hash_kind}; "
                "consulta ignorada"
            ),
        )
    if status != 200:
        return _error_lookup(
            hash_value,
            hash_kind,
            f"VirusTotal retornou HTTP {status} para {hash_kind}; consulta ignorada",
        )

    try:
        if isinstance(body, bytes):
            text = body.decode("utf-8")
        elif isinstance(body, str):
            text = body
        else:
            raise TypeError("corpo de resposta inválido")
        payload = json.loads(text)
    except (UnicodeDecodeError, TypeError, ValueError):
        return _error_lookup(
            hash_value,
            hash_kind,
            f"resposta JSON inválida do VirusTotal ({hash_kind})",
        )

    stats = _extract_stats(payload)
    if stats is None:
        return _error_lookup(
            hash_value,
            hash_kind,
            f"resposta do VirusTotal sem estatísticas ({hash_kind})",
        )

    return VTLookupResult(
        query_hash=hash_value,
        hash_kind=hash_kind,
        status="found",
        malicious=stats["malicious"],
        suspicious=stats["suspicious"],
        undetected=stats["undetected"],
        harmless=stats["harmless"],
        timeout=stats["timeout"],
    )


def _error_lookup(hash_value: str, hash_kind: str, message: str) -> VTLookupResult:
    return VTLookupResult(
        query_hash=hash_value,
        hash_kind=hash_kind,
        status="error",
        message=message,
    )


def _extract_stats(payload: object) -> dict[str, int] | None:
    if not isinstance(payload, dict):
        return None
    data = payload.get("data")
    if not isinstance(data, dict):
        return None
    attributes = data.get("attributes")
    if not isinstance(attributes, dict):
        return None
    raw_stats = attributes.get("last_analysis_stats")
    if not isinstance(raw_stats, dict):
        return None

    stats: dict[str, int] = {}
    for name in ("malicious", "suspicious", "undetected", "harmless", "timeout"):
        value = raw_stats.get(name, 0)
        if isinstance(value, bool) or not isinstance(value, int) or value < 0:
            value = 0
        stats[name] = value
    return stats


def _findings_for_lookup(result: VTLookupResult) -> list[Finding]:
    if result.status != "found":
        return []

    short_hash = f"{result.hash_kind} {result.query_hash[:12]}..."
    stats = {
        "malicious": result.malicious,
        "suspicious": result.suspicious,
        "undetected": result.undetected,
        "harmless": result.harmless,
        "timeout": result.timeout,
    }
    details: dict[str, object] = {
        "hash": result.query_hash,
        "hash_kind": result.hash_kind,
        "detection_ratio": result.detection_ratio,
        "stats": stats,
    }

    if result.malicious > 0:
        return [
            Finding(
                code="VT_MALICIOUS",
                message=(
                    f"VirusTotal: {result.malicious} detecção(ões) maliciosas "
                    f"para {short_hash} ({result.detection_ratio})"
                ),
                risk_level="ALTO_RISCO",
                score=VT_MALICIOUS_SCORE,
                details=details,
            )
        ]
    if result.suspicious > 0:
        return [
            Finding(
                code="VT_SUSPICIOUS",
                message=(
                    f"VirusTotal: {result.suspicious} detecção(ões) suspeitas "
                    f"para {short_hash} ({result.detection_ratio})"
                ),
                risk_level="ATENÇÃO",
                score=VT_SUSPICIOUS_SCORE,
                details=details,
            )
        ]
    return []


def _load_cache(path: Path) -> dict[str, dict[str, object]]:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    if not isinstance(data, dict) or data.get("version") != VT_CACHE_VERSION:
        return {}
    entries = data.get("entries")
    if not isinstance(entries, dict):
        return {}
    return {
        str(key): value
        for key, value in entries.items()
        if isinstance(value, dict)
    }


def _save_cache(path: Path, entries: dict[str, dict[str, object]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = {"version": VT_CACHE_VERSION, "entries": entries}
    text = json.dumps(payload, ensure_ascii=True, indent=2, sort_keys=True) + "\n"
    temp_name: str | None = None
    try:
        with tempfile.NamedTemporaryFile(
            "w",
            encoding="utf-8",
            dir=str(path.parent),
            prefix="vt_cache_",
            suffix=".tmp",
            delete=False,
        ) as handle:
            temp_name = handle.name
            handle.write(text)
        os.replace(temp_name, path)
        temp_name = None
    finally:
        if temp_name is not None:
            with contextlib.suppress(OSError):
                os.unlink(temp_name)


def _cache_entry_from_result(result: VTLookupResult, now: float) -> dict[str, object]:
    if result.status == "not_found":
        return {"fetched_at": now, "status": "not_found"}
    return {
        "fetched_at": now,
        "status": "found",
        "stats": {
            "malicious": result.malicious,
            "suspicious": result.suspicious,
            "undetected": result.undetected,
            "harmless": result.harmless,
            "timeout": result.timeout,
        },
    }


def _cached_lookup(
    hash_value: str,
    hash_kind: str,
    entries: dict[str, dict[str, object]],
    now: float,
    ttl: int,
) -> VTLookupResult | None:
    entry = entries.get(hash_value)
    if not isinstance(entry, dict):
        return None
    fetched_at = entry.get("fetched_at")
    if isinstance(fetched_at, bool) or not isinstance(fetched_at, (int, float)):
        return None
    age = now - float(fetched_at)
    if age < 0 or age >= ttl:
        return None
    status = entry.get("status")
    if status not in {"found", "not_found"}:
        return None

    stats = _clean_stats(entry.get("stats"))
    return VTLookupResult(
        query_hash=hash_value,
        hash_kind=hash_kind,
        status=status,
        cached=True,
        malicious=stats["malicious"],
        suspicious=stats["suspicious"],
        undetected=stats["undetected"],
        harmless=stats["harmless"],
        timeout=stats["timeout"],
    )


def _clean_stats(raw: object) -> dict[str, int]:
    stats: dict[str, int] = {}
    source = raw if isinstance(raw, dict) else {}
    for name in ("malicious", "suspicious", "undetected", "harmless", "timeout"):
        value = source.get(name, 0)
        if isinstance(value, bool) or not isinstance(value, int) or value < 0:
            value = 0
        stats[name] = value
    return stats


def _urllib_http_get(
    url: str,
    headers: dict[str, str],
    timeout: float,
) -> tuple[int, bytes]:
    import urllib.request

    request = urllib.request.Request(url, headers=headers, method="GET")
    with urllib.request.urlopen(request, timeout=timeout) as response:
        status = int(getattr(response, "status", 200))
        body = response.read(VT_MAX_RESPONSE_BYTES + 1)
    if len(body) > VT_MAX_RESPONSE_BYTES:
        raise ValueError("resposta do VirusTotal excede o limite de tamanho")
    return status, body
