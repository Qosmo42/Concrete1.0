"""HAR 1.2 importer."""

from __future__ import annotations

import base64
import binascii
import json
from urllib.parse import urlencode

from backend.core.errors import ParseError
from backend.models.entities import HeaderItem, ImportedRequest
from backend.services.text import detect_body_type, split_url, truncate_body

MAX_ENTRIES = 5000


def _header_items(raw: object) -> list[HeaderItem]:
    items: list[HeaderItem] = []
    if not isinstance(raw, list):
        return items
    for header in raw:
        if not isinstance(header, dict):
            continue
        name = str(header.get("name", "") or "").strip()
        if not name:
            continue
        items.append(HeaderItem(key=name, value=str(header.get("value", "") or "")))
    return items


def _decode_body_text(content: object) -> str:
    if not isinstance(content, dict):
        return ""
    text = content.get("text")
    if not isinstance(text, str) or not text:
        return ""
    if str(content.get("encoding", "")).lower() == "base64":
        try:
            decoded = base64.b64decode(text, validate=False).decode("utf-8")
        except (binascii.Error, ValueError, UnicodeDecodeError):
            return ""  # binary payloads (images, fonts) are skipped
        return truncate_body(decoded)
    return truncate_body(text)


def parse_har(content: str) -> list[ImportedRequest]:
    """Parse a HAR document into normalised request/response pairs."""
    try:
        doc = json.loads(content)
    except (ValueError, TypeError) as exc:
        raise ParseError(f"HAR file is not valid JSON: {exc}") from exc

    log = doc.get("log") if isinstance(doc, dict) else None
    entries = log.get("entries") if isinstance(log, dict) else None
    if not isinstance(entries, list):
        raise ParseError("Not a HAR file: the 'log.entries' list is missing.")
    if len(entries) > MAX_ENTRIES:
        raise ParseError(f"HAR file has {len(entries)} entries; the limit is {MAX_ENTRIES}.")

    results: list[ImportedRequest] = []
    for entry in entries:
        if not isinstance(entry, dict):
            continue
        request = entry.get("request")
        if not isinstance(request, dict):
            continue
        raw_url = str(request.get("url", "") or "").strip()
        if not raw_url:
            continue
        base_url, url_query = split_url(raw_url)

        headers = _header_items(request.get("headers"))

        # Prefer HAR's parsed queryString; fall back to the URL's query string.
        query_items: list[dict] = []
        raw_query = request.get("queryString")
        if isinstance(raw_query, list) and raw_query:
            for pair in raw_query:
                if not isinstance(pair, dict):
                    continue
                key = str(pair.get("name", "") or "")
                if key:
                    query_items.append({"key": key, "value": str(pair.get("value", "") or ""), "enabled": True})
        else:
            query_items = url_query

        post = request.get("postData") if isinstance(request.get("postData"), dict) else {}
        body = ""
        if isinstance(post.get("text"), str) and post["text"]:
            body = truncate_body(post["text"])
        elif isinstance(post.get("params"), list) and post["params"]:
            pairs = [
                (str(p.get("name", "") or ""), str(p.get("value", "") or ""))
                for p in post["params"]
                if isinstance(p, dict) and p.get("name")
            ]
            body = urlencode(pairs)
        mime = str(post.get("mimeType", "") or "").lower()
        if body:
            if "json" in mime:
                body_type = "json"
            elif "x-www-form-urlencoded" in mime:
                body_type = "form"
            else:
                body_type = detect_body_type(body)
        else:
            body_type = "none"

        response = entry.get("response") if isinstance(entry.get("response"), dict) else {}
        status = None
        try:
            if response.get("status") is not None:
                status = int(response["status"])
        except (TypeError, ValueError):
            status = None
        response_headers = _header_items(response.get("headers"))
        response_content = response.get("content") if isinstance(response.get("content"), dict) else {}
        response_body = _decode_body_text(response_content)
        response_content_type = str(response_content.get("mimeType", "") or "").split(";")[0].strip().lower()

        comment = entry.get("comment") if isinstance(entry.get("comment"), str) else ""
        results.append(
            ImportedRequest(
                name="",
                method=str(request.get("method", "GET") or "GET").upper(),
                url=base_url,
                headers=headers,
                query=[HeaderItem(**item) for item in query_items],
                body=body,
                body_type=body_type,  # type: ignore[arg-type]
                status_code=status,
                response_headers=response_headers,
                response_body=response_body,
                response_content_type=response_content_type,
                description=comment or "",
            )
        )

    if not results:
        raise ParseError("The HAR file did not contain any usable requests.")
    return results
