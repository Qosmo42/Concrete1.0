"""Import detection and persistence pipeline for HAR, Postman, OpenAPI, cURL and JSON."""

from __future__ import annotations

import json
import re
import sqlite3
from typing import Callable

from backend.core.config import ALLOWED_METHODS
from backend.core.database import utcnow
from backend.core.errors import ParseError
from backend.core.security import (
    decode_upload,
    mask_body,
    mask_headers,
    mask_query_items,
    mask_url,
    sanitize_filename,
)
from backend.models.entities import ImportedRequest
from backend.services.discovery import build_endpoint
from backend.services.parsers.curl import parse_curl
from backend.services.parsers.har import parse_har
from backend.services.parsers.json_collection import parse_json_collection
from backend.services.parsers.openapi import parse_openapi
from backend.services.parsers.postman import parse_postman
from backend.services.store import insert_endpoint, source_out

PARSERS: dict[str, Callable[[str], list[ImportedRequest]]] = {
    "har": parse_har,
    "postman": parse_postman,
    "openapi": parse_openapi,
    "curl": parse_curl,
    "json": parse_json_collection,
}

KIND_LABELS = {
    "har": "HAR file",
    "postman": "Postman collection",
    "openapi": "OpenAPI spec",
    "curl": "cURL commands",
    "json": "JSON collection",
}

_CURL_START = re.compile(r"(?mi)^\s*(?:\$\s*)?curl(?:\.exe)?\s")


def detect_kind(filename: str, content: str) -> str:
    """Best-effort detection of the import format from filename and content."""
    name = (filename or "").lower()
    extension = name.rsplit(".", 1)[-1] if "." in name else ""
    if extension == "har":
        return "har"
    text = (content or "").lstrip("\ufeff \t\r\n")
    lowered = text.lower()
    if _CURL_START.search(text) or lowered.startswith("curl "):
        return "curl"
    if text.startswith("{") or text.startswith("["):
        try:
            doc = json.loads(text)
        except ValueError:
            doc = None
            if extension in ("yaml", "yml") or "openapi:" in lowered or "swagger:" in lowered:
                return "openapi"
        if isinstance(doc, dict):
            if "openapi" in doc or "swagger" in doc:
                return "openapi"
            log = doc.get("log")
            if isinstance(log, dict) and isinstance(log.get("entries"), list):
                return "har"
            if isinstance(doc.get("item"), list):
                return "postman"
        return "json"
    if extension in ("yaml", "yml") or lowered.startswith(("openapi:", "swagger:")) or "\nopenapi:" in lowered:
        return "openapi"
    return "json"


def resolve_kind(kind: str, filename: str, content: str) -> str:
    requested = (kind or "auto").strip().lower()
    if requested == "auto":
        return detect_kind(filename, content)
    if requested not in PARSERS:
        raise ParseError(f"Unknown import type '{kind}'. Use har, postman, openapi, curl, json or auto.")
    return requested


def parse_document(kind: str, filename: str, content: str) -> tuple[str, list[ImportedRequest], list[str]]:
    """Validate and parse an uploaded document. Returns ``(kind, requests, warnings)``."""
    safe_name = sanitize_filename(filename or "pasted", default="pasted")
    text = decode_upload(content, filename=safe_name)
    resolved = resolve_kind(kind, filename or "", text)
    parser = PARSERS[resolved]
    try:
        items = parser(text)
    except ParseError:
        raise
    except Exception as exc:  # defensive: parsers should only raise ParseError
        raise ParseError(f"Could not parse the {KIND_LABELS[resolved]}: {exc}") from exc

    warnings: list[str] = []
    clean: list[ImportedRequest] = []
    unknown_methods: set[str] = set()
    for item in items:
        if not re.match(r"^https?://", item.url, re.IGNORECASE):
            continue
        if item.method not in ALLOWED_METHODS:
            unknown_methods.add(item.method)
            item.method = "GET"
        clean.append(item)
    if unknown_methods:
        warnings.append(
            "Unsupported HTTP method(s) "
            + ", ".join(sorted(unknown_methods))
            + " were imported as GET so they can be sent from the Request Builder."
        )
    if not clean:
        raise ParseError(f"The {KIND_LABELS[resolved]} did not contain any http(s) requests.")
    return resolved, clean, warnings


def _merge_records(records: list[dict]) -> list[dict]:
    """Merge duplicate requests (same method, host and templated path) within one import."""
    merged: dict[tuple[str, str, str], dict] = {}
    order: list[tuple[str, str, str]] = []
    for record in records:
        key = (record["method"], record["host"], record["path"])
        if key not in merged:
            merged[key] = record
            order.append(key)
            continue
        existing = merged[key]
        existing["occurrences"] += record["occurrences"]
        known = {q.get("key") for q in existing["query"]}
        for item in record["query"]:
            if item.get("key") not in known:
                existing["query"].append(item)
                known.add(item.get("key"))
    return [merged[key] for key in order]


def _sanitise_record(record: dict) -> dict:
    """Mask secrets before anything is written to SQLite."""
    record["headers"] = mask_headers(record["headers"])
    record["query"] = mask_query_items(record["query"])
    record["url"] = mask_url(record["url"])
    record["body"] = mask_body(record["body"])
    record["response_headers"] = mask_headers(record["response_headers"])
    return record


def import_document(conn: sqlite3.Connection, kind: str, filename: str, content: str) -> dict:
    """Parse an uploaded document and persist its endpoints and import record."""
    safe_name = sanitize_filename(filename or "pasted", default="pasted")
    resolved, items, warnings = parse_document(kind, filename or "", content)

    records = [_sanitise_record(build_endpoint(item)) for item in items]
    merged = _merge_records(records)
    if len(merged) < len(records):
        warnings.append(
            f"{len(records) - len(merged)} repeated request(s) were merged into existing endpoints "
            "(their occurrence count was increased)."
        )

    now = utcnow()
    display_name = safe_name if safe_name not in ("pasted", "upload") else f"{KIND_LABELS[resolved]} (pasted)"
    hosts = sorted({record["host"] for record in merged})
    meta = {
        "requests": len(records),
        "endpoints": len(merged),
        "hosts": hosts,
        "warnings": warnings,
    }
    cursor = conn.execute(
        "INSERT INTO sources (kind, name, filename, imported_at, item_count, meta) VALUES (?, ?, ?, ?, ?, ?)",
        (resolved, display_name, safe_name, now, len(records), json.dumps(meta)),
    )
    source_id = int(cursor.lastrowid)
    endpoint_ids = [insert_endpoint(conn, source_id, record, now) for record in merged]

    row = conn.execute("SELECT * FROM sources WHERE id = ?", (source_id,)).fetchone()
    return {
        "source": source_out(row),
        "kind": resolved,
        "imported": len(merged),
        "requests": len(records),
        "endpoint_ids": endpoint_ids,
        "hosts": hosts,
        "warnings": warnings,
    }
