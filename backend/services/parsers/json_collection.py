"""JSON request collection importer.

Accepted shapes::

    [{"name": "List users", "method": "GET", "url": "https://api.example.com/users"}, ...]

    {"requests": [...]}          # "items" is accepted as an alias
"""

from __future__ import annotations

import json
from typing import Any

from backend.core.errors import ParseError
from backend.models.entities import HeaderItem, ImportedRequest
from backend.services.text import detect_body_type, split_url, truncate_body


def _pairs(raw: Any) -> list[HeaderItem]:
    items: list[HeaderItem] = []
    if isinstance(raw, dict):
        for key, value in raw.items():
            items.append(HeaderItem(key=str(key), value="" if value is None else str(value)))
    elif isinstance(raw, list):
        for entry in raw:
            if isinstance(entry, dict) and entry.get("key"):
                items.append(
                    HeaderItem(
                        key=str(entry.get("key")),
                        value=str(entry.get("value", "") if entry.get("value") is not None else ""),
                        enabled=bool(entry.get("enabled", not entry.get("disabled", False))),
                    )
                )
    return items


def _query_items(raw: Any) -> list[dict]:
    items: list[dict] = []
    if isinstance(raw, dict):
        for key, value in raw.items():
            items.append({"key": str(key), "value": "" if value is None else str(value), "enabled": True})
    elif isinstance(raw, list):
        for entry in raw:
            if isinstance(entry, dict) and entry.get("key"):
                items.append(
                    {
                        "key": str(entry.get("key")),
                        "value": str(entry.get("value", "") if entry.get("value") is not None else ""),
                        "enabled": bool(entry.get("enabled", not entry.get("disabled", False))),
                    }
                )
    return items


def parse_json_collection(content: str) -> list[ImportedRequest]:
    """Parse an array of request objects (or an object with a ``requests`` array)."""
    try:
        doc = json.loads(content)
    except (ValueError, TypeError) as exc:
        raise ParseError(f"JSON collection is not valid JSON: {exc}") from exc

    if isinstance(doc, dict):
        entries = doc.get("requests") if isinstance(doc.get("requests"), list) else doc.get("items")
        if not isinstance(entries, list):
            raise ParseError("JSON collection must be an array of requests or an object with a 'requests' array.")
    elif isinstance(doc, list):
        entries = doc
    else:
        raise ParseError("JSON collection must be an array of requests or an object with a 'requests' array.")

    results: list[ImportedRequest] = []
    for index, entry in enumerate(entries, start=1):
        if not isinstance(entry, dict):
            continue
        raw_url = str(entry.get("url", "") or "").strip()
        if not raw_url:
            continue
        base_url, url_query = split_url(raw_url)
        query = _query_items(entry.get("query") if entry.get("query") is not None else entry.get("params"))
        if not query:
            query = url_query
        headers = _pairs(entry.get("headers"))

        body_raw = entry.get("body")
        body_text = ""
        if isinstance(body_raw, str):
            body_text = truncate_body(body_raw)
        elif isinstance(body_raw, (dict, list)):
            body_text = truncate_body(json.dumps(body_raw, indent=2, ensure_ascii=False))
        body_type = str(entry.get("body_type", "") or "").strip().lower()
        if body_type not in ("none", "json", "form", "raw"):
            body_type = detect_body_type(body_text, [h.model_dump() for h in headers])
        if not body_text:
            body_type = "none"
        if body_type == "json" and not any(h.key.lower() == "content-type" for h in headers):
            headers.append(HeaderItem(key="Content-Type", value="application/json"))

        method = str(entry.get("method", "GET") or "GET").strip().upper()
        name = str(entry.get("name") or entry.get("title") or "").strip()
        results.append(
            ImportedRequest(
                name=name or f"{method} {base_url.split('://', 1)[-1].split('/', 1)[-1] or '/'}",
                method=method,
                url=base_url,
                headers=headers,
                query=[HeaderItem(**q) for q in query],
                body=body_text,
                body_type=body_type,  # type: ignore[arg-type]
                status_code=None,
                description=str(entry.get("description", "") or "").strip(),
                tag=str(entry.get("tag", "") or ""),
            )
        )

    if not results:
        raise ParseError("The JSON collection did not contain any requests with a 'url'.")
    return results
