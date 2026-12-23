"""Zero-dependency client for the Micro-API Lab actors on Apify."""
from __future__ import annotations

import json
import os
import urllib.error
import urllib.request
from typing import Any, Dict, List, Optional, Sequence

APIFY_BASE = "https://api.apify.com/v2/acts"

ACTORS = {
    "web_page_to_markdown": "dealerstealer~html-to-markdown",
    "pdf_to_text": "dealerstealer~pdf-to-text-extractor",
    "validate_emails": "dealerstealer~email-validator-mx-check",
}

# Rough pay-per-result prices (USD), shown in tool descriptions so agents can budget.
PRICES = {
    "web_page_to_markdown": "$0.0003 per page",
    "pdf_to_text": "$0.002 per PDF",
    "validate_emails": "$0.0002 per email",
}


class MicroLabError(RuntimeError):
    pass


def _as_list(value: Any) -> List[str]:
    if value is None:
        return []
    if isinstance(value, str):
        parts = value.replace(",", "\n").split("\n")
        return [p.strip() for p in parts if p.strip()]
    return [str(v).strip() for v in value if str(v).strip()]


class MicroLabClient:
    def __init__(self, token: Optional[str] = None, timeout: int = 300):
        self.token = token or os.environ.get("APIFY_API_TOKEN") or os.environ.get("APIFY_TOKEN")
        self.timeout = timeout

    def run(self, actor: str, payload: Dict[str, Any]) -> List[Dict[str, Any]]:
        if not self.token:
            raise MicroLabError("Set APIFY_API_TOKEN (Apify Console -> Settings -> API & Integrations).")
        url = f"{APIFY_BASE}/{actor}/run-sync-get-dataset-items?timeout={max(self.timeout - 20, 30)}"
        req = urllib.request.Request(
            url,
            data=json.dumps(payload).encode("utf-8"),
            headers={
                "Authorization": f"Bearer {self.token}",
                "Content-Type": "application/json",
                "User-Agent": "microlab-tools/0.1.0",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                data = json.loads(resp.read().decode("utf-8") or "[]")
        except urllib.error.HTTPError as e:
            body = e.read().decode("utf-8", "replace")[:500]
            raise MicroLabError(f"Apify returned HTTP {e.code}: {body}") from e
        if not isinstance(data, list):
            raise MicroLabError(f"Unexpected response: {str(data)[:300]}")
        return data

    # --- tools -------------------------------------------------------------
    def web_page_to_markdown(self, urls: Sequence[str] | str, chunk_size: int = 0,
                             mode: str = "article") -> List[Dict[str, Any]]:
        """Fetch web pages and return clean Markdown (title, language, optional RAG chunks)."""
        payload: Dict[str, Any] = {"urls": _as_list(urls), "mode": mode,
                                   "outputFormat": "markdown", "dedupe": True}
        if chunk_size:
            payload.update(chunkSize=int(chunk_size), chunkOverlap=int(chunk_size) // 10)
        return self.run(ACTORS["web_page_to_markdown"], payload)

    def pdf_to_text(self, pdf_urls: Sequence[str] | str, page_range: str = "") -> List[Dict[str, Any]]:
        """Download PDFs by URL and return their text, page count and metadata."""
        payload: Dict[str, Any] = {"pdfUrls": _as_list(pdf_urls), "dedupe": True}
        if page_range:
            payload["pageRange"] = page_range
        return self.run(ACTORS["pdf_to_text"], payload)

    def validate_emails(self, emails: Sequence[str] | str) -> List[Dict[str, Any]]:
        """Check emails: syntax, MX records, disposable domains, typo suggestions, verdict."""
        return self.run(ACTORS["validate_emails"], {"emails": _as_list(emails), "dedupe": True})


_default: Optional[MicroLabClient] = None


def _client() -> MicroLabClient:
    global _default
    if _default is None:
        _default = MicroLabClient()
    return _default


def web_page_to_markdown(urls, chunk_size: int = 0, mode: str = "article"):
    return _client().web_page_to_markdown(urls, chunk_size=chunk_size, mode=mode)


def pdf_to_text(pdf_urls, page_range: str = ""):
    return _client().pdf_to_text(pdf_urls, page_range=page_range)


def validate_emails(emails):
    return _client().validate_emails(emails)
