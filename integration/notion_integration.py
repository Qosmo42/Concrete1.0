"""Deciplain's own Notion integration: read approved work, write honest progress back.

This is an independent client for the official Notion REST API (the same API and the same kind of
internal-integration token that Notion's own MCP server wraps). It does not depend on Claude Code's
Notion connection. The token lives only in KDE Wallet (provider ``notion``) or the
``DECIPLAIN_NOTION_TOKEN`` environment variable; it never reaches models, agents, logs or Notion.

Owner workflow (the eligibility contract):
  * The owner writes a task in a bound Notion data source (e.g. the shared Tasks database), links it
    to the bound Notion project page, writes the instructions in the page body, and sets the
    ``Deciplain`` select to ``Approved``. Nothing else is needed: no per-step approvals.
  * ``Hold`` means owner-reserved / do not run. Anything else (empty, ``Draft``) is ignored.
  * Approval counts only when the page's last edit was made by a configured owner Notion user, or
    when the content is unchanged since an owner-verified approval was already recorded. Deciplain's
    own writes can therefore never approve work, and an agent cannot approve itself.
  * Alternatively the owner approves the whole Notion project once in Deciplain Chat (see
    ``integration.project_approval``). Tasks whose content is exactly what was approved then need no
    'Approved' click. This is recorded as ``OWNER_CHAT_APPROVAL`` with a decision id, never as an owner
    edit in Notion. Tasks added or changed afterwards are parked until the owner approves again.
  * Titles containing ``NOT EXECUTION-AUTHORIZED`` are test records and are never eligible.
  * Withdrawing approval (Hold/Draft/empty, archiving, unsharing, moving project) stops unfinished
    work for that task without deleting anything.

Deciplain writes only its own fields (``Deciplain Status``, ``Deciplain Evidence``), the native
``Status`` (``In progress`` once; ``Done`` only after live, fully verified completion) and progress
comments. It never writes the approval field, title, body or project relation of an existing page. Under
an owner project approval it also creates rows for its own tasks, without setting the approval field.
Every HTTP call is
recorded as a NOTION_READ / NOTION_WRITE receipt, separate from model and agent dispatch records.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
import hashlib
import json
import os
import re
import time
import uuid
from pathlib import Path
from typing import Any, Callable, Dict, Iterable, List, Optional, Sequence, Tuple

from urllib.parse import parse_qs, urlsplit

import httpx

from integration.project_approval import (
    DECIPLAIN_SOURCE,
    PROVENANCE_DELEGATED,
    PROVENANCE_OWNER_CHAT,
    ProjectApproval,
    ProjectApprovalStore,
    admit_brief_task,
)
from integration.project_store import ProjectStateStore, utc_now_iso
from integration.work_backlog import (
    ACTIVE_WORK_ITEM_STATUSES,
    WorkBacklog,
    compute_work_item_content_hash,
    sanitize_intake_text,
    MAX_TITLE_CHARS,
)
from backend.platform_support.secrets import default_keyring

NOTION_API_BASE = "https://api.notion.com/v1"
NOTION_API_VERSION = "2025-09-03"
NOTION_CREDENTIAL_PROVIDER = "notion"
NOTION_TOKEN_ENV = "DECIPLAIN_NOTION_TOKEN"
TEST_RECORD_MARKER = "NOT EXECUTION-AUTHORIZED"
BINDING_PROOF_ACTION = "configure_notion_binding"
COMMENT_MARKER_PREFIX = "[deciplain:"
MAX_PROJECT_TASKS = 200

# Classification codes
ELIGIBLE = "ELIGIBLE"
WITHDRAWAL_CODES = frozenset(
    {"NOT_APPROVED", "OWNER_HOLD", "ARCHIVED", "WRONG_PROJECT", "WRONG_SOURCE", "INACCESSIBLE", "TEST_RECORD"}
)

_NOTION_ID_RE = re.compile(
    r"(?<![0-9a-fA-F])([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}|[0-9a-fA-F]{32})$"
)


class NotionIntegrationError(RuntimeError):
    pass


class NotionCredentialMissing(NotionIntegrationError):
    pass


class NotionApiError(NotionIntegrationError):
    def __init__(self, message: str, *, status: Optional[int] = None, code: str = "", outcome: str = "FAILED", request_id: str = "") -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.outcome = outcome  # FAILED (definitely not applied) or UNKNOWN (may have been applied)
        self.request_id = request_id


def normalize_notion_id(value: str) -> str:
    """Accepts a UUID (dashed or not) or a Notion URL and returns the dashed lowercase UUID.

    The id must stand alone: a malformed link (for example 33 hex characters) is rejected instead of being
    cut down to some other page's id, and title words or dates in a URL are never mistaken for the id.
    """
    raw = str(value or "").strip()
    if raw.startswith("collection://"):
        raw = raw[len("collection://"):]
    if "://" in raw:
        url = urlsplit(raw)
        peek = parse_qs(url.query).get("p")  # a page opened as a side peek: ?p=<page id>
        raw = peek[0] if peek else url.path.rstrip("/").rsplit("/", 1)[-1]
    m = _NOTION_ID_RE.search(raw)
    if m is None:
        raise ValueError(f"Not a Notion id or URL: {value!r}")
    h = m.group(1).replace("-", "").lower()
    return f"{h[0:8]}-{h[8:12]}-{h[12:16]}-{h[16:20]}-{h[20:32]}"


def _same_id(a: str, b: str) -> bool:
    try:
        return normalize_notion_id(a) == normalize_notion_id(b)
    except ValueError:
        return False


def _redact(text: str, token: Optional[str]) -> str:
    out = str(text or "")
    if token:
        out = out.replace(token, "[REDACTED_NOTION_TOKEN]")
    out = re.sub(r"(secret_|ntn_)[A-Za-z0-9]{10,}", "[REDACTED_NOTION_TOKEN]", out)
    return out[:500]


# ============================================================================ credentials


def resolve_notion_token(*, state_root: Path, keyring: Optional[Any] = None, allow_env_fallback: bool = True) -> Tuple[Optional[str], str]:
    """Resolves the Notion integration token in-process (KDE Wallet first, then env). Never logs it."""
    keyring_err = False
    if keyring is None:
        try:
            from backend.kde_keyring import FreedesktopSecretServiceKeyring

            keyring = default_keyring()
        except Exception:
            keyring = None
            keyring_err = True
    if keyring is not None:
        try:
            stored = keyring.load_provider_credential(state_root=state_root, provider=NOTION_CREDENTIAL_PROVIDER)
            if stored:
                return stored, "kde_wallet"
        except Exception:
            keyring_err = True
    if allow_env_fallback:
        env_val = (os.environ.get(NOTION_TOKEN_ENV) or "").strip()
        if env_val:
            return env_val, "environment"
    return None, ("keyring_unavailable" if keyring_err else "not_configured")


# ============================================================================ HTTP client


@dataclass
class NotionReceipt:
    receipt_id: str
    operation: str  # NOTION_READ | NOTION_WRITE
    method: str
    path: str
    target_id: str
    http_status: Optional[int]
    outcome: str  # OK | FAILED | UNKNOWN
    notion_request_id: str
    effect_key: str
    attempt: int
    duration_ms: int
    error: str
    created_at_utc: str


class NotionApiClient:
    """Minimal, explicit Notion REST client. Reads retry on 429/5xx; non-idempotent writes never auto-retry."""

    def __init__(
        self,
        token: str,
        *,
        base_url: str = NOTION_API_BASE,
        api_version: str = NOTION_API_VERSION,
        transport: Optional[httpx.BaseTransport] = None,
        timeout_seconds: float = 20.0,
        receipt_sink: Optional[Callable[[NotionReceipt], None]] = None,
        sleep_fn: Callable[[float], None] = time.sleep,
        max_retries: int = 3,
        read_only: bool = False,
    ) -> None:
        self.read_only = bool(read_only)
        if not str(token or "").strip():
            raise NotionCredentialMissing("Notion integration token is not configured.")
        self._token = token.strip()
        self.base_url = base_url.rstrip("/")
        self.api_version = api_version
        self._client = httpx.Client(
            transport=transport,
            timeout=httpx.Timeout(timeout_seconds),
            headers={
                "Authorization": f"Bearer {self._token}",
                "Notion-Version": api_version,
                "Content-Type": "application/json",
                "User-Agent": "deciplain-local/1.0",
            },
        )
        self.receipt_sink = receipt_sink
        self.sleep_fn = sleep_fn
        self.max_retries = max(0, int(max_retries))

    def close(self) -> None:
        self._client.close()

    def _emit(self, **kw: Any) -> None:
        if self.receipt_sink is None:
            return
        try:
            self.receipt_sink(
                NotionReceipt(receipt_id=f"nrcpt_{uuid.uuid4().hex[:12]}", created_at_utc=utc_now_iso(), **kw)
            )
        except Exception:
            pass

    def _request(
        self,
        method: str,
        path: str,
        *,
        target_id: str = "",
        params: Optional[Dict[str, Any]] = None,
        json_body: Optional[Dict[str, Any]] = None,
        idempotent: bool = True,
        effect_key: str = "",
    ) -> Dict[str, Any]:
        operation = "NOTION_READ" if method == "GET" or path.endswith("/query") else "NOTION_WRITE"
        if operation == "NOTION_WRITE" and self.read_only:
            raise NotionIntegrationError(f"READ_ONLY_CLIENT: refused {method} {path} (no Notion write attempted).")
        attempts = (self.max_retries + 1) if idempotent else 1
        last_err: Optional[NotionApiError] = None
        for attempt in range(1, attempts + 1):
            t0 = time.monotonic()
            try:
                resp = self._client.request(method, f"{self.base_url}{path}", params=params, json=json_body)
            except (httpx.TimeoutException, httpx.TransportError) as exc:
                dur = int((time.monotonic() - t0) * 1000)
                # A write that may have reached Notion has an UNKNOWN outcome; a read simply failed.
                outcome = "FAILED" if operation == "NOTION_READ" or isinstance(exc, httpx.ConnectError) else "UNKNOWN"
                self._emit(operation=operation, method=method, path=path, target_id=target_id, http_status=None,
                           outcome=outcome, notion_request_id="", effect_key=effect_key, attempt=attempt,
                           duration_ms=dur, error=_redact(type(exc).__name__, self._token))
                last_err = NotionApiError(f"Notion {method} {path} transport error: {type(exc).__name__}", outcome=outcome)
                if attempt < attempts:
                    self.sleep_fn(min(8.0, 0.5 * (2 ** (attempt - 1))))
                    continue
                raise last_err
            dur = int((time.monotonic() - t0) * 1000)
            req_id = resp.headers.get("x-notion-request-id") or resp.headers.get("x-request-id") or ""
            try:
                body = resp.json() if resp.content else {}
            except ValueError:
                body = {}
            if 200 <= resp.status_code < 300:
                self._emit(operation=operation, method=method, path=path, target_id=target_id,
                           http_status=resp.status_code, outcome="OK", notion_request_id=req_id,
                           effect_key=effect_key, attempt=attempt, duration_ms=dur, error="")
                return body if isinstance(body, dict) else {"results": body}
            code = str((body or {}).get("code") or "")
            message = _redact(str((body or {}).get("message") or resp.text[:200]), self._token)
            retryable = resp.status_code == 429 or resp.status_code >= 500
            # 5xx on a write may have been applied; 429 and 4xx were rejected before applying.
            outcome = "UNKNOWN" if (operation == "NOTION_WRITE" and resp.status_code >= 500) else "FAILED"
            self._emit(operation=operation, method=method, path=path, target_id=target_id,
                       http_status=resp.status_code, outcome=outcome, notion_request_id=req_id,
                       effect_key=effect_key, attempt=attempt, duration_ms=dur, error=f"{code}: {message}"[:500])
            last_err = NotionApiError(
                f"Notion {method} {path} -> HTTP {resp.status_code} {code}: {message}",
                status=resp.status_code, code=code, outcome=outcome, request_id=req_id,
            )
            if retryable and attempt < attempts and (idempotent or resp.status_code == 429):
                retry_after = resp.headers.get("retry-after")
                try:
                    delay = float(retry_after) if retry_after else 0.5 * (2 ** (attempt - 1))
                except ValueError:
                    delay = 1.0
                self.sleep_fn(min(30.0, max(0.0, delay)))
                continue
            raise last_err
        raise last_err or NotionApiError(f"Notion {method} {path} failed")

    # ---- reads
    def get_self(self) -> Dict[str, Any]:
        return self._request("GET", "/users/me")

    def list_users(self) -> List[Dict[str, Any]]:
        out: List[Dict[str, Any]] = []
        cursor: Optional[str] = None
        for _ in range(20):
            params: Dict[str, Any] = {"page_size": 100}
            if cursor:
                params["start_cursor"] = cursor
            body = self._request("GET", "/users", params=params)
            out.extend(body.get("results") or [])
            if not body.get("has_more"):
                break
            cursor = body.get("next_cursor")
        return out

    def retrieve_database(self, database_id: str) -> Dict[str, Any]:
        did = normalize_notion_id(database_id)
        return self._request("GET", f"/databases/{did}", target_id=did)

    def retrieve_data_source(self, data_source_id: str) -> Dict[str, Any]:
        dsid = normalize_notion_id(data_source_id)
        return self._request("GET", f"/data_sources/{dsid}", target_id=dsid)

    def query_data_source(self, data_source_id: str, *, filter_obj: Optional[Dict[str, Any]] = None,
                          max_results: int = 100) -> List[Dict[str, Any]]:
        dsid = normalize_notion_id(data_source_id)
        out: List[Dict[str, Any]] = []
        cursor: Optional[str] = None
        while len(out) < max_results:
            body: Dict[str, Any] = {"page_size": min(100, max_results - len(out))}
            if filter_obj:
                body["filter"] = filter_obj
            if cursor:
                body["start_cursor"] = cursor
            res = self._request("POST", f"/data_sources/{dsid}/query", target_id=dsid, json_body=body)
            out.extend(r for r in (res.get("results") or []) if isinstance(r, dict) and r.get("object") == "page")
            if not res.get("has_more"):
                break
            cursor = res.get("next_cursor")
        return out[:max_results]

    def retrieve_page(self, page_id: str) -> Dict[str, Any]:
        pid = normalize_notion_id(page_id)
        return self._request("GET", f"/pages/{pid}", target_id=pid)

    def list_block_children(self, block_id: str, *, max_blocks: int = 300) -> List[Dict[str, Any]]:
        bid = normalize_notion_id(block_id)
        out: List[Dict[str, Any]] = []
        cursor: Optional[str] = None
        while len(out) < max_blocks:
            params: Dict[str, Any] = {"page_size": 100}
            if cursor:
                params["start_cursor"] = cursor
            res = self._request("GET", f"/blocks/{bid}/children", target_id=bid, params=params)
            out.extend(res.get("results") or [])
            if not res.get("has_more"):
                break
            cursor = res.get("next_cursor")
        return out[:max_blocks]

    def list_comments(self, page_id: str, *, max_comments: int = 300) -> List[Dict[str, Any]]:
        pid = normalize_notion_id(page_id)
        out: List[Dict[str, Any]] = []
        cursor: Optional[str] = None
        while len(out) < max_comments:
            params: Dict[str, Any] = {"block_id": pid, "page_size": 100}
            if cursor:
                params["start_cursor"] = cursor
            res = self._request("GET", "/comments", target_id=pid, params=params)
            out.extend(res.get("results") or [])
            if not res.get("has_more"):
                break
            cursor = res.get("next_cursor")
        return out

    # ---- writes (allow-listed by the caller; see NotionProjectSync._assert_writable_properties)
    def update_page_properties(self, page_id: str, properties: Dict[str, Any], *, effect_key: str) -> Dict[str, Any]:
        pid = normalize_notion_id(page_id)
        # Setting property values is idempotent, so a retry cannot create a duplicate effect.
        return self._request("PATCH", f"/pages/{pid}", target_id=pid, json_body={"properties": properties},
                             idempotent=True, effect_key=effect_key)

    def create_comment(self, page_id: str, text: str, *, effect_key: str) -> Dict[str, Any]:
        pid = normalize_notion_id(page_id)
        chunks = [text[i:i + 1900] for i in range(0, min(len(text), 5700), 1900)] or [""]
        return self._request(
            "POST", "/comments", target_id=pid,
            json_body={"parent": {"page_id": pid}, "rich_text": [{"type": "text", "text": {"content": c}} for c in chunks]},
            idempotent=False, effect_key=effect_key,
        )


    def create_page(self, data_source_id: str, *, properties: Dict[str, Any], paragraphs: Sequence[str], effect_key: str) -> Dict[str, Any]:
        """Creates one row. Never auto-retried: call it through NotionStateStore.create_page_once."""
        dsid = normalize_notion_id(data_source_id)
        children = [
            {"object": "block", "type": "paragraph", "paragraph": {"rich_text": [{"type": "text", "text": {"content": p[:1900]}}]}}
            for p in paragraphs if p
        ][:90]
        return self._request(
            "POST", "/pages", target_id=dsid,
            json_body={"parent": {"type": "data_source_id", "data_source_id": dsid}, "properties": properties, "children": children},
            idempotent=False, effect_key=effect_key,
        )


# ============================================================================ page parsing


def _plain(rich: Any) -> str:
    if not isinstance(rich, list):
        return ""
    return "".join(str((r or {}).get("plain_text") or ((r or {}).get("text") or {}).get("content") or "") for r in rich)


def page_title(page: Dict[str, Any]) -> str:
    for prop in (page.get("properties") or {}).values():
        if isinstance(prop, dict) and prop.get("type") == "title":
            return _plain(prop.get("title"))
    return ""


def page_select(page: Dict[str, Any], name: str) -> Tuple[bool, Optional[str]]:
    """Returns (property_exists, value) for a select or status property."""
    prop = (page.get("properties") or {}).get(name)
    if not isinstance(prop, dict):
        return False, None
    ptype = prop.get("type")
    val = prop.get(ptype) if ptype in ("select", "status") else None
    return True, (str(val.get("name")) if isinstance(val, dict) and val.get("name") is not None else None)


def page_relation_ids(page: Dict[str, Any], name: str) -> Tuple[bool, List[str]]:
    prop = (page.get("properties") or {}).get(name)
    if not isinstance(prop, dict) or prop.get("type") != "relation":
        return False, []
    out = []
    for r in prop.get("relation") or []:
        try:
            out.append(normalize_notion_id(str((r or {}).get("id") or "")))
        except ValueError:
            continue
    return True, out


def page_parent_data_source(page: Dict[str, Any]) -> str:
    parent = page.get("parent") or {}
    for key in ("data_source_id", "database_id"):
        if parent.get(key):
            try:
                return normalize_notion_id(parent[key]) if key == "data_source_id" else ""
            except ValueError:
                return ""
    return ""


_TEXT_BLOCK_TYPES = {
    "paragraph": "", "heading_1": "# ", "heading_2": "## ", "heading_3": "### ",
    "bulleted_list_item": "- ", "numbered_list_item": "1. ", "quote": "> ", "callout": "", "toggle": "",
}


def blocks_to_text(blocks: Sequence[Dict[str, Any]], children: Optional[Dict[str, List[Dict[str, Any]]]] = None, depth: int = 0) -> str:
    """Owner-written page body -> plain text. Child pages, databases, embeds and synced copies are skipped."""
    lines: List[str] = []
    indent = "  " * depth
    for b in blocks:
        btype = b.get("type")
        data = b.get(btype) if isinstance(b.get(btype), dict) else {}
        if btype in _TEXT_BLOCK_TYPES:
            lines.append(f"{indent}{_TEXT_BLOCK_TYPES[btype]}{_plain(data.get('rich_text'))}")
        elif btype == "to_do":
            lines.append(f"{indent}- [{'x' if data.get('checked') else ' '}] {_plain(data.get('rich_text'))}")
        elif btype == "code":
            lines.append(f"{indent}```{data.get('language') or ''}\n{_plain(data.get('rich_text'))}\n{indent}```")
        elif btype == "divider":
            lines.append(f"{indent}---")
        else:
            continue
        if children and b.get("id") in children:
            nested = blocks_to_text(children[b["id"]], children, depth + 1)
            if nested:
                lines.append(nested)
    return "\n".join(lines).strip()


def fetch_page_body_text(client: NotionApiClient, page_id: str, *, max_blocks: int = 300,
                         top_blocks: Optional[List[Dict[str, Any]]] = None) -> str:
    top = client.list_block_children(page_id, max_blocks=max_blocks) if top_blocks is None else top_blocks
    children: Dict[str, List[Dict[str, Any]]] = {}
    budget = max_blocks - len(top)
    for b in top:
        if budget <= 0:
            break
        if b.get("has_children") and b.get("type") in (set(_TEXT_BLOCK_TYPES) | {"to_do"}):
            kids = client.list_block_children(b["id"], max_blocks=min(100, budget))
            children[b["id"]] = kids
            budget -= len(kids)
    return blocks_to_text(top, children)


# ============================================================================ binding


@dataclass
class NotionBinding:
    """Owner-signed link between one Deciplain project and one Notion data source + project page."""

    project_id: str
    data_source_id: str
    notion_project_page_id: str
    owner_user_ids: List[str]
    approval_property: str = "Deciplain"
    approved_value: str = "Approved"
    hold_value: str = "Hold"
    project_relation_property: str = "Project"
    depends_on_property: str = ""
    status_property: str = "Deciplain Status"
    evidence_property: str = "Deciplain Evidence"
    native_status_property: str = "Status"
    native_status_type: str = "status"  # "status" or "select"
    native_in_progress_value: str = "In progress"
    native_done_value: str = "Done"
    sync_native_status: bool = True
    post_comments: bool = True
    writeback_enabled: bool = True
    poll_interval_seconds: float = 120.0
    max_tasks_per_sync: int = 50
    created_by: str = ""
    created_at_utc: str = ""

    def validate(self) -> None:
        self.data_source_id = normalize_notion_id(self.data_source_id)
        self.notion_project_page_id = normalize_notion_id(self.notion_project_page_id)
        self.owner_user_ids = sorted({normalize_notion_id(u) for u in self.owner_user_ids})
        if not self.owner_user_ids:
            raise ValueError("NOTION_BINDING_INVALID: at least one owner Notion user id is required.")
        protected = {self.approval_property, self.project_relation_property}
        written = {self.status_property, self.evidence_property} | ({self.native_status_property} if self.sync_native_status else set())
        if protected & written:
            raise ValueError("NOTION_BINDING_INVALID: Deciplain may never write the approval or project property.")
        if self.native_status_type not in ("status", "select"):
            raise ValueError("NOTION_BINDING_INVALID: native_status_type must be 'status' or 'select'.")
        if not (30.0 <= float(self.poll_interval_seconds) <= 3600.0):
            raise ValueError("NOTION_BINDING_INVALID: poll_interval_seconds must be between 30 and 3600.")

    def signing_fields(self) -> Dict[str, Any]:
        d = asdict(self)
        d.pop("created_at_utc", None)
        return d


class NotionStateStore:
    """Notion binding, receipt and writeback-effect records inside the project's own database."""

    def __init__(self, store: ProjectStateStore) -> None:
        self.store = store
        conn = store._connect()
        try:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS notion_bindings (
                    binding_id TEXT PRIMARY KEY,
                    project_id TEXT NOT NULL,
                    binding_json TEXT NOT NULL,
                    binding_hmac TEXT NOT NULL,
                    status TEXT NOT NULL,
                    created_at_utc TEXT NOT NULL,
                    updated_at_utc TEXT NOT NULL
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS notion_receipts (
                    receipt_id TEXT PRIMARY KEY,
                    project_id TEXT NOT NULL,
                    operation TEXT NOT NULL,
                    method TEXT NOT NULL,
                    path TEXT NOT NULL,
                    target_id TEXT NOT NULL,
                    http_status INTEGER,
                    outcome TEXT NOT NULL,
                    notion_request_id TEXT NOT NULL,
                    effect_key TEXT NOT NULL,
                    attempt INTEGER NOT NULL,
                    duration_ms INTEGER NOT NULL,
                    error TEXT NOT NULL,
                    created_at_utc TEXT NOT NULL
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS notion_writebacks (
                    effect_key TEXT PRIMARY KEY,
                    project_id TEXT NOT NULL,
                    work_item_id TEXT NOT NULL,
                    page_id TEXT NOT NULL,
                    state_version INTEGER NOT NULL,
                    status_label TEXT NOT NULL,
                    properties_applied INTEGER NOT NULL DEFAULT 0,
                    comment_state TEXT NOT NULL DEFAULT 'NONE',
                    comment_id TEXT NOT NULL DEFAULT '',
                    native_status_written TEXT NOT NULL DEFAULT '',
                    status TEXT NOT NULL,
                    attempts INTEGER NOT NULL DEFAULT 0,
                    last_error TEXT NOT NULL DEFAULT '',
                    created_at_utc TEXT NOT NULL,
                    updated_at_utc TEXT NOT NULL
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS notion_intake_observations (
                    obs_id INTEGER PRIMARY KEY AUTOINCREMENT,
                    project_id TEXT NOT NULL,
                    page_id TEXT NOT NULL,
                    code TEXT NOT NULL,
                    detail TEXT NOT NULL,
                    last_edited_time TEXT NOT NULL,
                    observed_at_utc TEXT NOT NULL
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS notion_created_pages (
                    project_id TEXT NOT NULL,
                    effect_key TEXT NOT NULL,
                    page_id TEXT NOT NULL DEFAULT '',
                    state TEXT NOT NULL,
                    updated_at_utc TEXT NOT NULL,
                    updated_at_epoch REAL NOT NULL,
                    PRIMARY KEY (project_id, effect_key)
                )
                """
            )
        finally:
            conn.close()

    # ---- pages created by Deciplain
    def created_pages(self, project_id: str) -> Dict[str, str]:
        """effect_key -> page id, for pages that are known to exist."""
        conn = self.store._connect()
        try:
            return {r["effect_key"]: r["page_id"] for r in conn.execute(
                "SELECT effect_key, page_id FROM notion_created_pages WHERE project_id = ? AND state = 'CREATED'", (project_id,)).fetchall()}
        finally:
            conn.close()

    def _set_created_page(self, project_id: str, effect_key: str, state: str, page_id: str, now: float) -> None:
        conn = self.store._connect()
        try:
            conn.execute(
                """
                INSERT INTO notion_created_pages (project_id, effect_key, page_id, state, updated_at_utc, updated_at_epoch) VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(project_id, effect_key) DO UPDATE SET page_id = excluded.page_id, state = excluded.state,
                    updated_at_utc = excluded.updated_at_utc, updated_at_epoch = excluded.updated_at_epoch
                """,
                (project_id, effect_key, page_id, state, utc_now_iso(), now),
            )
        finally:
            conn.close()

    def create_page_once(self, project_id: str, client: "NotionApiClient", *, data_source_id: str, title: str, effect_key: str,
                         paragraphs: Sequence[str], properties: Optional[Dict[str, Any]] = None, now: float) -> str:
        """Creates one Notion row at most once, even when an earlier attempt's outcome is unknown.

        The page carries a marker. After an ambiguous attempt the row is looked up by title and marker before
        anything is sent again; while Notion may still be indexing it, nothing is sent at all.
        """
        conn = self.store._connect()
        try:
            row = conn.execute("SELECT * FROM notion_created_pages WHERE project_id = ? AND effect_key = ?", (project_id, effect_key)).fetchone()
        finally:
            conn.close()
        if row is not None and row["state"] == "CREATED":
            return str(row["page_id"])
        marker = f"{COMMENT_MARKER_PREFIX}{effect_key}]"
        if row is not None and row["state"] in ("SENDING", "UNKNOWN"):
            for page in client.query_data_source(data_source_id, filter_obj={"and": [{"property": "title", "title": {"equals": title}}]}, max_results=25):
                if marker in fetch_page_body_text(client, str(page["id"])):
                    found = normalize_notion_id(str(page["id"]))
                    self._set_created_page(project_id, effect_key, "CREATED", found, now)
                    return found
            if now - float(row["updated_at_epoch"]) < 60.0:
                raise NotionIntegrationError("NOTION_CREATE_UNCONFIRMED: an earlier create may still be appearing in Notion; checking again later.")
        self._set_created_page(project_id, effect_key, "SENDING", "", now)
        try:
            res = client.create_page(
                data_source_id, effect_key=effect_key, paragraphs=[*list(paragraphs)[:88], marker],
                properties={"title": {"title": [{"type": "text", "text": {"content": title}}]}, **(properties or {})},
            )
        except NotionApiError as exc:
            self._set_created_page(project_id, effect_key, "UNKNOWN" if exc.outcome == "UNKNOWN" else "FAILED", "", now)
            raise
        created = normalize_notion_id(str(res.get("id") or ""))
        self._set_created_page(project_id, effect_key, "CREATED", created, now)
        return created

    # ---- binding
    def save_binding(self, binding: NotionBinding, *, boundary: Any) -> Dict[str, Any]:
        binding.validate()
        sig = boundary.sign_grant_payload(binding.signing_fields())
        now = utc_now_iso()
        bid = f"nbind_{uuid.uuid4().hex[:12]}"
        conn = self.store._connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            conn.execute(
                "UPDATE notion_bindings SET status = 'REPLACED', updated_at_utc = ? WHERE project_id = ? AND status = 'ACTIVE'",
                (now, binding.project_id),
            )
            conn.execute(
                "INSERT INTO notion_bindings (binding_id, project_id, binding_json, binding_hmac, status, created_at_utc, updated_at_utc) VALUES (?, ?, ?, ?, 'ACTIVE', ?, ?)",
                (bid, binding.project_id, json.dumps(asdict(binding), sort_keys=True), sig, now, now),
            )
            conn.execute("COMMIT;")
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()
        return {"binding_id": bid, **asdict(binding)}

    def revoke_binding(self, project_id: str) -> int:
        conn = self.store._connect()
        try:
            cur = conn.execute(
                "UPDATE notion_bindings SET status = 'REVOKED', updated_at_utc = ? WHERE project_id = ? AND status = 'ACTIVE'",
                (utc_now_iso(), project_id),
            )
            return int(cur.rowcount or 0)
        finally:
            conn.close()

    def load_active_binding(self, project_id: str, *, boundary: Any) -> Optional[NotionBinding]:
        """Returns the ACTIVE binding only if its owner HMAC verifies (fail closed otherwise)."""
        conn = self.store._connect()
        try:
            row = conn.execute(
                "SELECT * FROM notion_bindings WHERE project_id = ? AND status = 'ACTIVE' ORDER BY created_at_utc DESC LIMIT 1",
                (project_id,),
            ).fetchone()
        finally:
            conn.close()
        if row is None:
            return None
        binding = NotionBinding(**json.loads(row["binding_json"]))
        if boundary is None or not boundary.verify_grant_signature(binding.signing_fields(), row["binding_hmac"]):
            raise NotionIntegrationError("NOTION_BINDING_SIGNATURE_INVALID: binding was not signed by the local owner key.")
        return binding

    # ---- receipts
    def record_receipt(self, project_id: str, r: NotionReceipt) -> None:
        conn = self.store._connect()
        try:
            conn.execute(
                """
                INSERT OR IGNORE INTO notion_receipts (receipt_id, project_id, operation, method, path, target_id, http_status,
                    outcome, notion_request_id, effect_key, attempt, duration_ms, error, created_at_utc)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (r.receipt_id, project_id, r.operation, r.method, r.path, r.target_id, r.http_status, r.outcome,
                 r.notion_request_id, r.effect_key, r.attempt, r.duration_ms, r.error, r.created_at_utc),
            )
        finally:
            conn.close()

    def list_receipts(self, project_id: str, *, effect_key: Optional[str] = None) -> List[Dict[str, Any]]:
        conn = self.store._connect()
        try:
            if effect_key is None:
                rows = conn.execute("SELECT * FROM notion_receipts WHERE project_id = ? ORDER BY created_at_utc, rowid", (project_id,)).fetchall()
            else:
                rows = conn.execute("SELECT * FROM notion_receipts WHERE project_id = ? AND effect_key = ? ORDER BY created_at_utc, rowid", (project_id, effect_key)).fetchall()
            return [dict(r) for r in rows]
        finally:
            conn.close()

    # ---- intake observations (why each page was or was not taken)
    def record_observation(self, project_id: str, page_id: str, code: str, detail: str, last_edited_time: str) -> None:
        conn = self.store._connect()
        try:
            last = conn.execute(
                "SELECT code, last_edited_time FROM notion_intake_observations WHERE project_id = ? AND page_id = ? ORDER BY obs_id DESC LIMIT 1",
                (project_id, page_id),
            ).fetchone()
            if last is not None and last["code"] == code and last["last_edited_time"] == last_edited_time:
                return
            conn.execute(
                "INSERT INTO notion_intake_observations (project_id, page_id, code, detail, last_edited_time, observed_at_utc) VALUES (?, ?, ?, ?, ?, ?)",
                (project_id, page_id, code, detail[:300], last_edited_time, utc_now_iso()),
            )
        finally:
            conn.close()

    def list_observations(self, project_id: str) -> List[Dict[str, Any]]:
        conn = self.store._connect()
        try:
            return [dict(r) for r in conn.execute("SELECT * FROM notion_intake_observations WHERE project_id = ? ORDER BY obs_id", (project_id,)).fetchall()]
        finally:
            conn.close()

    # ---- writeback effects
    def get_writeback(self, effect_key: str) -> Optional[Dict[str, Any]]:
        conn = self.store._connect()
        try:
            row = conn.execute("SELECT * FROM notion_writebacks WHERE effect_key = ?", (effect_key,)).fetchone()
            return dict(row) if row else None
        finally:
            conn.close()

    def last_applied_writeback(self, work_item_id: str) -> Optional[Dict[str, Any]]:
        conn = self.store._connect()
        try:
            row = conn.execute(
                "SELECT * FROM notion_writebacks WHERE work_item_id = ? AND status = 'APPLIED' ORDER BY state_version DESC LIMIT 1",
                (work_item_id,),
            ).fetchone()
            return dict(row) if row else None
        finally:
            conn.close()

    def native_status_history(self, work_item_id: str) -> List[str]:
        conn = self.store._connect()
        try:
            return [r["native_status_written"] for r in conn.execute(
                "SELECT native_status_written FROM notion_writebacks WHERE work_item_id = ? AND native_status_written != '' AND properties_applied = 1 ORDER BY state_version",
                (work_item_id,),
            ).fetchall()]
        finally:
            conn.close()

    def upsert_writeback(self, effect_key: str, **fields: Any) -> None:
        now = utc_now_iso()
        conn = self.store._connect()
        try:
            exists = conn.execute("SELECT 1 FROM notion_writebacks WHERE effect_key = ?", (effect_key,)).fetchone()
            if exists is None:
                cols = ["effect_key", "created_at_utc", "updated_at_utc"] + list(fields)
                vals = [effect_key, now, now] + list(fields.values())
                conn.execute(f"INSERT INTO notion_writebacks ({', '.join(cols)}) VALUES ({', '.join('?' for _ in cols)})", vals)
            else:
                sets = ", ".join(f"{k} = ?" for k in fields) + ", updated_at_utc = ?"
                conn.execute(f"UPDATE notion_writebacks SET {sets} WHERE effect_key = ?", list(fields.values()) + [now, effect_key])
        finally:
            conn.close()


# ============================================================================ eligibility


@dataclass
class NotionTaskClassification:
    page_id: str
    code: str
    detail: str
    title: str = ""
    objective_text: str = ""
    content_sha256: str = ""
    depends_on_refs: List[str] = field(default_factory=list)
    approval: Dict[str, Any] = field(default_factory=dict)
    url: str = ""
    last_edited_time: str = ""

    @property
    def eligible(self) -> bool:
        return self.code == ELIGIBLE


def classify_notion_task(
    page: Dict[str, Any],
    *,
    binding: NotionBinding,
    body_text: Optional[str],
    bot_user_id: str,
    previous_item: Optional[Dict[str, Any]] = None,
    project_approval: Optional[ProjectApproval] = None,
    chat_governed: bool = False,
) -> NotionTaskClassification:
    """Pure, deterministic eligibility decision for one Notion page. Never infers approval from prose.

    `project_approval` must already be verified (ProjectApprovalStore.load_active). It covers a page only
    while the page's content and its approval field are exactly what the owner saw when approving.
    `chat_governed`: the owner decides about this project in Deciplain Chat. Then nothing in Notion approves work,
    whoever made the last edit: a tool connected to the owner's account cannot be told apart from the owner.
    """
    chat_governed = chat_governed or project_approval is not None
    pid = normalize_notion_id(str(page.get("id") or ""))
    title_raw = page_title(page)
    base = dict(page_id=pid, title=title_raw[:MAX_TITLE_CHARS], url=str(page.get("url") or ""),
                last_edited_time=str(page.get("last_edited_time") or ""))
    if page.get("in_trash") or page.get("archived") or page.get("is_archived"):
        return NotionTaskClassification(code="ARCHIVED", detail="page is archived or in trash", **base)
    parent_ds = page_parent_data_source(page)
    if parent_ds and parent_ds != binding.data_source_id:
        return NotionTaskClassification(code="WRONG_SOURCE", detail=f"page belongs to data source {parent_ds}", **base)
    has_rel, rel_ids = page_relation_ids(page, binding.project_relation_property)
    if not has_rel:
        return NotionTaskClassification(code="WRONG_PROJECT", detail=f"no '{binding.project_relation_property}' relation", **base)
    if binding.notion_project_page_id not in rel_ids:
        return NotionTaskClassification(code="WRONG_PROJECT", detail="not linked to the bound Notion project", **base)
    has_appr, appr_val = page_select(page, binding.approval_property)
    if not has_appr:
        return NotionTaskClassification(code="NOT_APPROVED", detail=f"no '{binding.approval_property}' property", **base)
    if appr_val == binding.hold_value:
        return NotionTaskClassification(code="OWNER_HOLD", detail="owner set Hold (owner-reserved, not executed)", **base)
    chat_task = project_approval.task(pid) if project_approval is not None else None
    chat_stopped = project_approval is not None and previous_item is not None and previous_item.get("approval_reset") and (
        (previous_item.get("approval") or {}).get("decision_id") == project_approval.decision_id
        or (
            str(previous_item.get("updated_at_utc") or "") >= project_approval.approved_at_utc
            # Ending the replaced version is part of approving the new one. It does not stop the new one.
            and not str(previous_item.get("status_reason") or "").startswith("APPROVAL_SUPERSEDED")
        )
    )
    editor = str(((page.get("last_edited_by") or {}).get("id")) or "")
    editor_norm = ""
    try:
        editor_norm = normalize_notion_id(editor) if editor else ""
    except ValueError:
        editor_norm = ""
    bot_norm = normalize_notion_id(bot_user_id) if bot_user_id else ""
    from_owner_account = bool(editor_norm) and editor_norm in binding.owner_user_ids and editor_norm != bot_norm
    # Also marking a covered task 'Approved' from the owner's account is no reason to stop it. It adds nothing: the text must still match.
    chat_possible = chat_task is not None and chat_task["state"] == "INCLUDED" and not chat_stopped and (
        appr_val == chat_task["approval_value"] or (appr_val == binding.approved_value and from_owner_account)
    )
    if appr_val != binding.approved_value and not chat_possible:
        if project_approval is not None and chat_task is None and (previous_item is None or previous_item.get("approval_reset")):
            return NotionTaskClassification(code="NOT_IN_APPROVED_VERSION", detail="added after the owner approved this project; needs the owner's approval", **base)
        return NotionTaskClassification(code="NOT_APPROVED", detail=f"'{binding.approval_property}' is {appr_val or 'empty'}", **base)
    if project_approval is not None and chat_task is None:
        return NotionTaskClassification(code="NOT_IN_APPROVED_VERSION", detail="not part of the version the owner approved in Deciplain; setting 'Approved' in Notion does not add it", **base)
    if TEST_RECORD_MARKER.lower() in title_raw.lower():
        return NotionTaskClassification(code="TEST_RECORD", detail="test record marked NOT EXECUTION-AUTHORIZED", **base)
    if body_text is None:
        return NotionTaskClassification(code="BODY_UNAVAILABLE", detail="page body could not be read", **base)
    clean_title, _ = sanitize_intake_text(title_raw, max_chars=MAX_TITLE_CHARS)
    clean_title = clean_title.replace("\n", " ").strip()
    clean_body, _ = sanitize_intake_text(body_text)
    if not clean_body:
        return NotionTaskClassification(code="EMPTY_OBJECTIVE", detail="page body has no instructions", **base)
    deps: List[str] = []
    if binding.depends_on_property:
        _has, deps = page_relation_ids(page, binding.depends_on_property)
    content_sha = compute_work_item_content_hash(title=clean_title or "(untitled task)", objective_text=clean_body, depends_on_refs=deps)
    approval: Dict[str, Any] = {
        "channel": "notion",
        "approval_property": binding.approval_property,
        "approval_value": appr_val,
        "page_last_edited_by": editor_norm,
        "page_last_edited_time": base["last_edited_time"],
        "observed_at_utc": utc_now_iso(),
    }
    # Only the owner's 'Approved' approves an edited text. Editing a Draft task is not a decision (see the field's own description).
    if not chat_governed and appr_val == binding.approved_value and from_owner_account:
        approval["provenance"] = "OWNER_LAST_EDIT"
        approval["approved_by_notion_user"] = editor_norm
    elif (
        not chat_governed
        and previous_item is not None
        and previous_item.get("content_sha256") == content_sha
        and not previous_item.get("approval_reset")
        and (previous_item.get("approval") or {}).get("provenance") in ("OWNER_LAST_EDIT", "PREVIOUSLY_VERIFIED_SAME_CONTENT")
    ):
        approval["provenance"] = "PREVIOUSLY_VERIFIED_SAME_CONTENT"
        approval["approved_by_notion_user"] = (previous_item.get("approval") or {}).get("approved_by_notion_user", "")
    elif chat_possible and project_approval is not None and project_approval.covered_task(pid, content_sha) is not None:
        approval = project_approval.item_approval(content_sha256=content_sha, extra={
            "notion_approval_value": appr_val,  # what Notion shows; the approval itself was given in Deciplain Chat
            "page_last_edited_by": editor_norm,
            "page_last_edited_time": base["last_edited_time"],
            "observed_at_utc": approval["observed_at_utc"],
        })
    elif chat_possible:
        return NotionTaskClassification(
            code="CHANGED_SINCE_APPROVAL", detail="content changed after the owner approved this project; needs the owner's approval",
            content_sha256=content_sha, **base,
        )
    elif chat_governed:
        return NotionTaskClassification(
            code="APPROVAL_PROVENANCE_UNVERIFIED",
            detail="'Approved' in Notion does not approve work in this project; the owner approves it in Deciplain",
            content_sha256=content_sha, **base,
        )
    else:
        who = "Deciplain itself" if (editor_norm and editor_norm == bot_norm) else (editor_norm or "unknown")
        return NotionTaskClassification(
            code="APPROVAL_PROVENANCE_UNVERIFIED",
            detail=f"last edit by {who}, not a configured owner; owner must re-save the approval",
            content_sha256=content_sha, **base,
        )
    return NotionTaskClassification(
        code=ELIGIBLE, detail="owner-approved", objective_text=clean_body, content_sha256=content_sha,
        depends_on_refs=deps, approval=approval, **{**base, "title": clean_title or "(untitled task)"},
    )


# ============================================================================ sync (intake + writeback)


_STATUS_LABELS = {
    "QUEUED": "Queued",
    "IN_PROGRESS": "In progress",
    "WAITING_FOR_OWNER": "Waiting for owner",
    "BLOCKED": "Blocked",
    "PLAN_FAILED": "Blocked",
    "COMPLETED_UNVERIFIED": "Needs review",
    "WITHDRAWN": "Withdrawn",
    "SUPERSEDED": "Withdrawn",
}


class NotionProjectSync:
    """Runs Notion intake and writeback for one bound Deciplain project (no model or agent dispatch here)."""

    def __init__(
        self,
        *,
        store: ProjectStateStore,
        project_id: str,
        binding: NotionBinding,
        client: NotionApiClient,
        execution_mode: str,
        clock_fn: Callable[[], float] = time.time,
        boundary: Optional[Any] = None,
    ) -> None:
        self.boundary = boundary  # needed to verify owner project approvals; without it none is ever used
        self.approvals = ProjectApprovalStore(store, clock_fn=clock_fn)
        self.store = store
        self.project_id = project_id
        self.binding = binding
        self.client = client
        self.execution_mode = execution_mode
        self.clock_fn = clock_fn
        self.state = NotionStateStore(store)
        self.backlog = WorkBacklog(store)
        self._bot_user_id: Optional[str] = None
        self._last_intake_at: Optional[float] = None
        self._backoff_until: float = 0.0
        self._failures = 0
        if client.receipt_sink is None:
            client.receipt_sink = lambda r: self.state.record_receipt(project_id, r)

    # ---- scheduling
    def seconds_until_next_intake(self) -> float:
        now = float(self.clock_fn())
        if self._backoff_until > now:
            return self._backoff_until - now
        if self._last_intake_at is None:
            return 0.0
        return max(0.0, self._last_intake_at + float(self.binding.poll_interval_seconds) - now)

    def run_cycle(self, *, force_intake: bool = False) -> Dict[str, Any]:
        """One governed sync pass. Errors are recorded and backed off; they never raise into the worker."""
        out: Dict[str, Any] = {"intake": None, "writeback": None, "error": None}
        now = float(self.clock_fn())
        try:
            if force_intake or (now >= self._backoff_until and self.seconds_until_next_intake() <= 0.0):
                out["intake"] = self.run_intake()
                self._last_intake_at = float(self.clock_fn())
            out["writeback"] = self.run_writeback()
            self._failures = 0
        except Exception as exc:
            self._failures += 1
            self._backoff_until = now + min(1800.0, 30.0 * (2 ** min(6, self._failures - 1)))
            out["error"] = _redact(f"{type(exc).__name__}: {exc}", getattr(self.client, "_token", None))
            self.store.record_orchestrator_event(
                project_id=self.project_id, event_type="NOTION_SYNC_FAILED", severity="WARNING",
                payload={"error": out["error"], "retry_in_seconds": round(self._backoff_until - now, 1)},
            )
        return out

    def _bot_id(self) -> str:
        if self._bot_user_id is None:
            me = self.client.get_self()
            self._bot_user_id = normalize_notion_id(str(me.get("id") or ""))
            if self._bot_user_id in self.binding.owner_user_ids:
                raise NotionIntegrationError("NOTION_BINDING_INVALID: the integration bot cannot be an owner user.")
        return self._bot_user_id

    def _project_approval(self) -> Optional[ProjectApproval]:
        """The verified ACTIVE owner decision for exactly this Notion project, or None."""
        proj = self.store.get_project(self.project_id)
        if self.boundary is None or proj is None or not proj.get("workspace_path"):
            return None
        approval, _reason = self.approvals.load_active(self.project_id, boundary=self.boundary, workspace_dir=proj["workspace_path"])
        if approval is None or approval.notion_project_page_id != self.binding.notion_project_page_id:
            return None
        return approval

    def _page_ref(self, item: Dict[str, Any], created: Dict[str, str]) -> str:
        """The Notion page that shows this work item ('' when it has none yet)."""
        if item["source"] == "notion":
            return str(item["source_ref"])
        return created.get(f"task:{item['source_ref']}", "") if item["source"] == DECIPLAIN_SOURCE else ""

    # ---- intake
    def run_intake(self) -> Dict[str, Any]:
        b = self.binding
        bot = self._bot_id()
        approval = self._project_approval()
        linked = {"property": b.project_relation_property, "relation": {"contains": b.notion_project_page_id}}
        if approval is None:
            filter_obj = {"and": [{"property": b.approval_property, "select": {"equals": b.approved_value}}, linked]}
            limit = int(b.max_tasks_per_sync)
        else:
            # Every task of the approved project is looked at, so new and changed ones can be shown to the owner.
            admit_brief_task(self.approvals, approval)
            filter_obj = {"and": [linked]}
            limit = max(int(b.max_tasks_per_sync), MAX_PROJECT_TASKS)
        pages = self.client.query_data_source(b.data_source_id, filter_obj=filter_obj, max_results=limit)
        report: Dict[str, Any] = {"queried": len(pages), "actions": [], "skipped": []}
        seen: set = set()
        for page in pages:
            pid = normalize_notion_id(str(page.get("id") or ""))
            seen.add(pid)
            self._intake_one(page, bot, report)

        # Re-check known Notion work that the approved query no longer returns (approval removed, moved, deleted).
        recheck: Dict[str, Dict[str, Any]] = {}
        for item in reversed(self.backlog.list(self.project_id)):
            if item["source"] != "notion" or item["source_ref"] in seen or item["source_ref"] in recheck:
                continue
            if item["status"] in ACTIVE_WORK_ITEM_STATUSES or (not item["approval_reset"] and len(recheck) < 50):
                recheck[item["source_ref"]] = item
        # Rows Deciplain created for its own tasks: the owner may have archived or unshared one to stop it.
        own_pages = self.state.created_pages(self.project_id)
        for item in self.backlog.list(self.project_id, statuses=ACTIVE_WORK_ITEM_STATUSES):
            page_ref = self._page_ref(item, own_pages)
            if item["source"] == DECIPLAIN_SOURCE and page_ref and page_ref not in seen and page_ref not in recheck:
                recheck[page_ref] = item
        for ref, item in recheck.items():
            try:
                page = self.client.retrieve_page(ref)
            except NotionApiError as exc:
                if exc.status in (403, 404):
                    self._withdraw(ref, "INACCESSIBLE", f"Notion page no longer accessible (HTTP {exc.status})", report, item=item)
                    continue
                raise
            self._intake_one(page, bot, report, recheck_only=True)

        self.backlog.update_dependency_state(self.project_id)
        return report

    def _withdraw(self, ref: str, code: str, detail: str, report: Dict[str, Any], item: Optional[Dict[str, Any]] = None) -> None:
        source, source_ref = (item["source"], item["source_ref"]) if item is not None else ("notion", ref)
        withdrawn = self.backlog.withdraw_source(project_id=self.project_id, source=source, source_ref=source_ref, reason=f"{code}: {detail}")
        self.state.record_observation(self.project_id, ref, code, detail, "")
        if withdrawn:
            report["actions"].append({"page_id": ref, "action": "WITHDRAWN", "code": code, "work_items": withdrawn})

    def why_not_current(self, item: Dict[str, Any]) -> Optional[Dict[str, str]]:
        """Reads Notion again and says why this work is no longer what the owner approved; None if it still is.

        Same rules as intake. Raises if Notion cannot be read: then nobody knows whether the work is current.
        """
        decision_based = self.approvals.needs_decision(item)
        approval = self._project_approval() if decision_based else None
        if decision_based and approval is None:
            return {"code": "APPROVAL_ENDED", "detail": "the owner's project approval no longer applies"}
        what = "project"
        try:
            if approval is not None:
                from integration.notion_sources import project_text_changed

                changed = project_text_changed(self.client, approval)
                if changed:
                    return {"code": "PROJECT_CHANGED", "detail": changed}
            what = "task"
            ref = self._page_ref(item, self.state.created_pages(self.project_id))
            if not ref:
                return None
            page = self.client.retrieve_page(ref)
            if item["source"] != "notion":  # a row Deciplain made for its own task: only the owner's stop signals count
                _has, value = page_select(page, self.binding.approval_property)
                linked = self.binding.notion_project_page_id in page_relation_ids(page, self.binding.project_relation_property)[1]
                gone = page.get("in_trash") or page.get("archived") or page.get("is_archived")
                if gone or not linked or value == self.binding.hold_value:
                    return {"code": "OWNER_HOLD" if value == self.binding.hold_value else "ARCHIVED", "detail": "stopped on its Notion row"}
                return None
            cls = classify_notion_task(page, binding=self.binding, body_text=fetch_page_body_text(self.client, ref), bot_user_id=self._bot_id(),
                                       previous_item=item, project_approval=self._project_approval(), chat_governed=decision_based)
        except NotionApiError as exc:
            if exc.status not in (403, 404):
                raise
            return {"code": "INACCESSIBLE", "detail": f"the Notion {what} page is no longer accessible (HTTP {exc.status})"}
        if not cls.eligible:
            return {"code": cls.code, "detail": cls.detail}
        if cls.content_sha256 != item["content_sha256"]:
            return {"code": "CONTENT_CHANGED", "detail": "the task text or its dependencies changed after this work was planned"}
        return None

    def _intake_one(self, page: Dict[str, Any], bot: str, report: Dict[str, Any], recheck_only: bool = False) -> None:
        pid = normalize_notion_id(str(page.get("id") or ""))
        previous = self.backlog.latest_for_ref(self.project_id, "notion", pid)
        approval, governed = self._project_approval(), self.approvals.governs(self.project_id)
        own_ref = next((k[len("task:"):] for k, v in self.state.created_pages(self.project_id).items() if v == pid and k.startswith("task:")), None)
        if own_ref is not None and previous is None and self._intake_own_task_page(page, pid, own_ref, report):
            return
        # Structural checks first; the body is only fetched for pages that could be eligible.
        cls = classify_notion_task(page, binding=self.binding, body_text=None, bot_user_id=bot, previous_item=previous,
                                   project_approval=approval, chat_governed=governed)
        if cls.code == "BODY_UNAVAILABLE":
            try:
                body = fetch_page_body_text(self.client, pid)
            except NotionApiError as exc:
                if exc.status not in (403, 404):
                    raise
                body = None
            if body is not None:
                cls = classify_notion_task(page, binding=self.binding, body_text=body, bot_user_id=bot, previous_item=previous,
                                           project_approval=approval, chat_governed=governed)
        self.state.record_observation(self.project_id, pid, cls.code, cls.detail, cls.last_edited_time)
        if cls.eligible:
            res = self.backlog.enqueue(
                project_id=self.project_id, source="notion", source_ref=pid, title=cls.title,
                objective_text=cls.objective_text, source_url=cls.url, approval=cls.approval,
                depends_on_refs=cls.depends_on_refs,
            )
            if res["action"] != "DUPLICATE":
                report["actions"].append({"page_id": pid, "action": res["action"], "work_item_id": res["work_item"]["work_item_id"]})
            return
        if cls.code in WITHDRAWAL_CODES:
            if previous is not None and (previous["status"] in ACTIVE_WORK_ITEM_STATUSES or not previous["approval_reset"]):
                self._withdraw(pid, cls.code, cls.detail, report)
            elif not recheck_only:
                report["skipped"].append({"page_id": pid, "code": cls.code})
            return
        # Unverified provenance or unreadable/empty body: never take it, never cancel owner-approved work.
        if (
            previous is not None
            and previous["status"] in ACTIVE_WORK_ITEM_STATUSES
            and cls.content_sha256
            and cls.content_sha256 != previous["content_sha256"]
        ):
            self.backlog.note_unapproved_change(project_id=self.project_id, source="notion", source_ref=pid,
                                                detail=f"{cls.code}: {cls.detail}")
        report["skipped"].append({"page_id": pid, "code": cls.code})

    def _intake_own_task_page(self, page: Dict[str, Any], pid: str, own_ref: str, report: Dict[str, Any]) -> bool:
        """A row Deciplain created shows work that is already queued; it is never a second request to do it.

        The owner can still stop it (Hold, archive, trash, or unlink). Once the work ended, a row set to 'Approved'
        is judged like any other task (returns False).
        """
        _has, value = page_select(page, self.binding.approval_property)
        _rel, rel_ids = page_relation_ids(page, self.binding.project_relation_property)
        code = ""
        if page.get("in_trash") or page.get("archived") or page.get("is_archived"):
            code = "ARCHIVED"
        elif value == self.binding.hold_value:
            code = "OWNER_HOLD"
        elif self.binding.notion_project_page_id not in rel_ids:
            code = "WRONG_PROJECT"
        if not code and value == self.binding.approved_value:
            current = self.backlog.latest_for_ref(self.project_id, DECIPLAIN_SOURCE, own_ref)
            if current is None or current["status"] not in ACTIVE_WORK_ITEM_STATUSES:
                return False
        self.state.record_observation(self.project_id, pid, code or "DECIPLAIN_TASK", "row created by Deciplain for its own queued task",
                                      str(page.get("last_edited_time") or ""))
        if code:
            withdrawn = self.backlog.withdraw_source(project_id=self.project_id, source=DECIPLAIN_SOURCE, source_ref=own_ref, reason=f"{code}: set on the Notion row")
            if withdrawn:
                report["actions"].append({"page_id": pid, "action": "WITHDRAWN", "code": code, "work_items": withdrawn})
        return True

    def _intake_before_write(self, page_id: str, bot: str) -> None:
        """If the owner edited the page since our last look, read it before our write replaces last_edited_by."""
        try:
            page = self.client.retrieve_page(page_id)
        except NotionApiError as exc:
            if exc.status in (403, 404):
                return
            raise
        editor = str(((page.get("last_edited_by") or {}).get("id")) or "")
        try:
            editor = normalize_notion_id(editor) if editor else ""
        except ValueError:
            editor = ""
        seen = [o for o in self.state.list_observations(self.project_id) if o["page_id"] == page_id]
        last_seen = seen[-1]["last_edited_time"] if seen else ""
        if editor != bot and str(page.get("last_edited_time") or "") != last_seen:
            self._intake_one(page, bot, {"actions": [], "skipped": []}, recheck_only=True)

    # ---- writeback
    def _assert_writable_properties(self, props: Dict[str, Any]) -> None:
        b = self.binding
        allowed = {b.status_property, b.evidence_property} | ({b.native_status_property} if b.sync_native_status else set())
        bad = set(props) - allowed
        if bad or b.approval_property in props or b.project_relation_property in props:
            raise NotionIntegrationError(f"WRITEBACK_PROPERTY_FORBIDDEN: {sorted(bad)}")

    def _label_and_native(self, item: Dict[str, Any], global_hold: bool) -> Tuple[str, Optional[str], bool]:
        """Returns (Deciplain Status label, native status to write or None, verified_live_done)."""
        b = self.binding
        status = item["status"]
        live_done = (
            status == "COMPLETED_VERIFIED"
            and self.execution_mode == "live"
            and item.get("execution_origin") != "SIMULATED"
            and bool(item["evidence"].get("tasks"))
            and all(t.get("verified") for t in item["evidence"]["tasks"] if t.get("status") == "COMPLETED")
        )
        if status == "COMPLETED_VERIFIED":
            label = "Verified done" if live_done else "Verified (simulated test)"
        elif global_hold and status in ACTIVE_WORK_ITEM_STATUSES:
            label = "On hold (owner rejection)"
        elif item.get("evidence", {}).get("unapproved_change") and status in ACTIVE_WORK_ITEM_STATUSES:
            label = "Needs re-approval"
        else:
            label = _STATUS_LABELS.get(status, status.title())
        native: Optional[str] = None
        # The owner's own Status column only moves for live execution; offline/simulated runs never touch it.
        if b.sync_native_status and self.execution_mode == "live" and item.get("execution_origin") != "SIMULATED":
            history = self.state.native_status_history(item["work_item_id"])
            if live_done and b.native_done_value not in history:
                native = b.native_done_value
            elif status == "IN_PROGRESS" and not history:
                native = b.native_in_progress_value
        return label, native, live_done

    def _evidence_text(self, item: Dict[str, Any], label: str) -> str:
        parts = [f"Deciplain {item['work_item_id']} rev {item['revision_no']}: {label}"]
        origin = "SIMULATED/OFFLINE" if (item.get("execution_origin") == "SIMULATED" or self.execution_mode != "live") else "LIVE"
        parts.append(f"execution: {origin}")
        tasks = item["evidence"].get("tasks") or []
        if tasks:
            done = sum(1 for t in tasks if t.get("verified"))
            parts.append(f"{done}/{len(tasks)} tasks verified")
            parts.append("; ".join(
                f"{t['task_id']} {t.get('status')}" + (f" tests {t['tests']} ({t['verification_id']})" if t.get("verified") else "")
                for t in tasks
            ))
        appr = item.get("approval") or {}
        if appr.get("provenance") == PROVENANCE_OWNER_CHAT:
            parts.append(f"approved by verified owner via Deciplain chat (decision {appr.get('decision_id')})")
        elif appr.get("provenance") == PROVENANCE_DELEGATED:
            parts.append(f"{PROVENANCE_DELEGATED}: routine task added by Deciplain under owner decision {appr.get('decision_id')}, "
                         f"task rev {appr.get('task_revision')}; not a separate owner approval")
        if item.get("status_reason"):
            parts.append(f"note: {item['status_reason']}")
        if item.get("evidence", {}).get("unapproved_change"):
            parts.append(f"unapproved change ignored: {item['evidence']['unapproved_change']}")
        return " · ".join(parts)[:1900]

    def _create_own_task_pages(self) -> None:
        """Gives each task Deciplain added (or built from the project page) its own row in the shared Tasks source."""
        if self._project_approval() is None:
            return
        created = self.state.created_pages(self.project_id)
        newest = {i["source_ref"]: i for i in self.backlog.list(self.project_id) if i["source"] == DECIPLAIN_SOURCE}
        for ref, item in newest.items():
            if f"task:{ref}" in created or item["status"] not in ACTIVE_WORK_ITEM_STATUSES:
                continue
            paragraphs = [p for block in str(item["objective_text"]).split("\n\n") for p in (block[i:i + 1900] for i in range(0, len(block), 1900))]
            # The approval field is left empty on purpose: only the owner sets it.
            self.state.create_page_once(
                self.project_id, self.client, data_source_id=self.binding.data_source_id, title=item["title"],
                effect_key=f"task:{ref}", paragraphs=paragraphs, now=float(self.clock_fn()),
                properties={self.binding.project_relation_property: {"relation": [{"id": self.binding.notion_project_page_id}]}},
            )

    def run_writeback(self) -> Dict[str, Any]:
        b = self.binding
        report: Dict[str, Any] = {"applied": [], "skipped": 0}
        if not b.writeback_enabled:
            return report
        global_hold = self.store.get_active_global_rejection_hold(self.project_id) is not None
        self._create_own_task_pages()
        created = self.state.created_pages(self.project_id)
        pending = [i for i in self.backlog.list(self.project_id)
                   if self._page_ref(i, created) and int(i["state_version"]) > int(i["writeback_version"])]
        if not pending:
            return report
        bot = self._bot_id()
        for ref in sorted({self._page_ref(i, created) for i in pending}):
            self._intake_before_write(ref, bot)
        items = [{**i, "page_ref": self._page_ref(i, created)} for i in self.backlog.list(self.project_id) if self._page_ref(i, created)]
        newest_seq: Dict[str, int] = {}
        for i in items:
            newest_seq[i["page_ref"]] = max(newest_seq.get(i["page_ref"], 0), int(i["seq"]))
        for item in items:
            if int(item["state_version"]) <= int(item["writeback_version"]):
                continue
            version = int(item["state_version"])
            if int(item["seq"]) < newest_seq[item["page_ref"]]:
                # A newer revision of the same Notion task owns the page's fields now.
                self.backlog.mark_written_back(item["work_item_id"], version)
                report["skipped"] += 1
                continue
            effect_key = f"{item['work_item_id']}:v{version}"
            existing = self.state.get_writeback(effect_key)
            if existing is not None and existing["status"] == "APPLIED":
                self.backlog.mark_written_back(item["work_item_id"], version)
                continue
            label, native, _live = self._label_and_native(item, global_hold)
            props: Dict[str, Any] = {
                b.status_property: {"select": {"name": label}},
                b.evidence_property: {"rich_text": [{"type": "text", "text": {"content": self._evidence_text(item, label)}}]},
            }
            if native:
                props[b.native_status_property] = {b.native_status_type: {"name": native}}
            self._assert_writable_properties(props)
            attempts = int(existing["attempts"]) + 1 if existing else 1
            prev_state = existing["comment_state"] if existing else "NONE"
            self.state.upsert_writeback(
                effect_key, project_id=self.project_id, work_item_id=item["work_item_id"], page_id=item["page_ref"],
                state_version=version, status_label=label, status="PENDING", attempts=attempts,
            )
            try:
                self.client.update_page_properties(item["page_ref"], props, effect_key=effect_key)
                self.state.upsert_writeback(effect_key, properties_applied=1, native_status_written=native or "")
                last = self.state.last_applied_writeback(item["work_item_id"])
                if b.post_comments and (last is None or last["status_label"] != label):
                    marker = f"{COMMENT_MARKER_PREFIX}{effect_key}]"
                    already = False
                    if prev_state in ("SENDING", "UNKNOWN"):
                        # A previous attempt may have posted it: look before posting again.
                        already = any(marker in _plain(c.get("rich_text")) for c in self.client.list_comments(item["page_ref"]))
                    if not already:
                        self.state.upsert_writeback(effect_key, comment_state="SENDING")
                        text = f"{marker} Deciplain status: {label}. {self._evidence_text(item, label)}"
                        try:
                            res = self.client.create_comment(item["page_ref"], text, effect_key=effect_key)
                        except NotionApiError as exc:
                            self.state.upsert_writeback(effect_key, comment_state="UNKNOWN" if exc.outcome == "UNKNOWN" else "FAILED")
                            raise
                        self.state.upsert_writeback(effect_key, comment_state="POSTED", comment_id=str(res.get("id") or ""))
                    else:
                        self.state.upsert_writeback(effect_key, comment_state="POSTED_EARLIER")
                self.state.upsert_writeback(effect_key, status="APPLIED", last_error="")
                self.backlog.mark_written_back(item["work_item_id"], version)
                report["applied"].append({"work_item_id": item["work_item_id"], "label": label, "native": native, "effect_key": effect_key})
            except NotionApiError as exc:
                self.state.upsert_writeback(effect_key, status="FAILED", last_error=str(exc)[:300])
                raise
        return report


# ============================================================================ read-only probe


NO_OWNER_PLACEHOLDER = "00000000-0000-0000-0000-000000000000"


def probe_notion_data_source(
    client: NotionApiClient,
    *,
    data_source_id: str,
    project_page_id: str,
    owner_user_ids: Sequence[str] = (),
    max_pages: int = 25,
) -> Dict[str, Any]:
    """Read-only connectivity + discovery check. Writes nothing to Notion or to any local database.

    Verifies authentication, data-source access and schema, then classifies the pages linked to the
    project with the same eligibility rules intake uses, WITHOUT the 'Approved' filter, so Draft/Hold
    records are visible. Nothing is queued, planned or executed.
    """
    if not client.read_only:
        raise NotionIntegrationError("probe requires a read-only client")
    out: Dict[str, Any] = {"authentication": None, "data_source": None, "schema": None, "project_page": None, "pages": []}
    me = client.get_self()
    bot = normalize_notion_id(str(me.get("id") or ""))
    out["authentication"] = {"ok": True, "integration_bot_user_id": bot, "integration_name": me.get("name"),
                             "workspace_name": (me.get("bot") or {}).get("workspace_name")}
    owners = [normalize_notion_id(u) for u in owner_user_ids] or [NO_OWNER_PLACEHOLDER]
    if bot in owners:
        raise NotionIntegrationError("the integration bot cannot be an owner user")
    binding = NotionBinding(project_id="probe", data_source_id=data_source_id, notion_project_page_id=project_page_id,
                            owner_user_ids=owners)
    binding.validate()
    ds = client.retrieve_data_source(binding.data_source_id)
    out["data_source"] = {"ok": True, "id": binding.data_source_id, "title": _plain(ds.get("title"))}
    props = {k: (v or {}).get("type") for k, v in (ds.get("properties") or {}).items()}
    expect = {
        binding.approval_property: ("select",),
        binding.project_relation_property: ("relation",),
        binding.status_property: ("select",),
        binding.evidence_property: ("rich_text",),
        binding.native_status_property: ("status", "select"),
    }
    out["schema"] = {name: {"found": props.get(name), "ok": props.get(name) in types} for name, types in expect.items()}
    rel = (ds.get("properties") or {}).get(binding.project_relation_property) or {}
    if rel.get("type") == "relation":
        target = (rel.get("relation") or {}).get("data_source_id") or (rel.get("relation") or {}).get("database_id") or ""
        out["schema"][binding.project_relation_property]["relation_target"] = target
    else:
        out["schema"][binding.project_relation_property]["hint"] = (
            "Notion hides a relation property from an integration that cannot read the related database; "
            "share the related (test) Projects database with the integration."
        )
    try:
        page = client.retrieve_page(binding.notion_project_page_id)
        out["project_page"] = {"shared_with_integration": True, "title": page_title(page)}
    except NotionApiError as exc:
        if exc.status not in (403, 404):
            raise
        out["project_page"] = {"shared_with_integration": False,
                               "note": "not required for intake (the relation filter uses only the page id)"}
    pages = client.query_data_source(
        binding.data_source_id,
        filter_obj={"property": binding.project_relation_property, "relation": {"contains": binding.notion_project_page_id}},
        max_results=max_pages,
    )
    for p in pages:
        cls = classify_notion_task(p, binding=binding, body_text=None, bot_user_id=bot)
        out["pages"].append({
            "page_id": cls.page_id, "title": cls.title, "classification": cls.code, "detail": cls.detail,
            "would_queue": False if cls.code != "BODY_UNAVAILABLE" else "needs body + owner provenance (not evaluated by probe)",
        })
    out["owner_provenance_evaluated"] = owners != [NO_OWNER_PLACEHOLDER]
    out["notion_writes"] = 0
    return out


# ============================================================================ explicit test-only writeback check


WRITEBACK_TEST_LABEL = "TEST — NOT EXECUTION-AUTHORIZED"


class LostResponseTransport(httpx.BaseTransport):
    """Test harness: forwards the first matching write to Notion, then discards the response (ambiguous outcome)."""

    def __init__(self, inner: httpx.BaseTransport, *, method: str, path_contains: str) -> None:
        self.inner = inner
        self.method = method
        self.path_contains = path_contains
        self.dropped: List[Dict[str, Any]] = []

    def handle_request(self, request: httpx.Request) -> httpx.Response:
        resp = self.inner.handle_request(request)
        if not self.dropped and request.method == self.method and self.path_contains in request.url.path:
            resp.read()
            self.dropped.append({"method": request.method, "path": request.url.path, "real_http_status": resp.status_code})
            raise httpx.ReadTimeout("simulated lost response (request was sent)", request=request)
        return resp

    def close(self) -> None:
        self.inner.close()


def _writeback_snapshot(page: Dict[str, Any], binding: NotionBinding) -> Dict[str, Any]:
    _h1, approval = page_select(page, binding.approval_property)
    _h2, native = page_select(page, binding.native_status_property)
    _h3, rel = page_relation_ids(page, binding.project_relation_property)
    _h4, dstatus = page_select(page, binding.status_property)
    ev_prop = (page.get("properties") or {}).get(binding.evidence_property) or {}
    return {
        "title": page_title(page),
        "approval": approval,
        "native_status": native,
        "project_relation": sorted(rel),
        "deciplain_status": dstatus,
        "deciplain_evidence": _plain(ev_prop.get("rich_text")),
        "last_edited_time": page.get("last_edited_time"),
        "last_edited_by": ((page.get("last_edited_by") or {}).get("id")),
        "in_trash": bool(page.get("in_trash") or page.get("archived")),
    }


def run_writeback_test(
    client: NotionApiClient,
    *,
    data_source_id: str,
    project_page_id: str,
    page_id: str,
    effect_key: str,
    include_comment: bool = False,
) -> Dict[str, Any]:
    """Explicit, test-only Notion writeback check against ONE TEST / NOT EXECUTION-AUTHORIZED record.

    Writes only 'Deciplain Status' and 'Deciplain Evidence' (plus, optionally, one marked comment) to
    fixed TEST values. Idempotent by design: before writing it reads Notion and skips any effect that is
    already present, and an ambiguous (lost-response) write is reconciled by reading back, never by
    blind re-sending. No model, agent, worker, backlog or project state is involved.
    """
    if client.read_only:
        raise NotionIntegrationError("writeback test needs a write-capable client")
    binding = NotionBinding(project_id="writeback_test", data_source_id=data_source_id,
                            notion_project_page_id=project_page_id, owner_user_ids=[NO_OWNER_PLACEHOLDER])
    binding.validate()
    pid = normalize_notion_id(page_id)
    if not re.fullmatch(r"[A-Za-z0-9_.:-]{8,120}", effect_key or ""):
        raise ValueError("effect_key must be 8-120 chars of [A-Za-z0-9_.:-]")
    report: Dict[str, Any] = {"target_page_id": pid, "effect_key": effect_key, "steps": []}

    before_page = client.retrieve_page(pid)
    before = _writeback_snapshot(before_page, binding)
    report["before"] = before
    # Fail closed unless this is an isolated, clearly marked, non-approved test record.
    problems = []
    parent_ds = page_parent_data_source(before_page)
    if parent_ds != binding.data_source_id:
        problems.append(f"page is not in the test data source ({parent_ds or 'unknown'})")
    if TEST_RECORD_MARKER.lower() not in before["title"].lower():
        problems.append("title lacks the NOT EXECUTION-AUTHORIZED marker")
    if before["approval"] == binding.approved_value:
        problems.append("record is Approved; the writeback test never touches approved work")
    if binding.notion_project_page_id not in before["project_relation"]:
        problems.append("record is not linked to the test project")
    if before["in_trash"]:
        problems.append("record is archived")
    if problems:
        raise NotionIntegrationError("WRITEBACK_TEST_REFUSED: " + "; ".join(problems))
    body_before = fetch_page_body_text(client, pid)

    desired_status = WRITEBACK_TEST_LABEL
    desired_evidence = (f"{WRITEBACK_TEST_LABEL} · Deciplain writeback test only · effect {effect_key} · "
                        "no work was planned or executed")
    props = {
        binding.status_property: {"select": {"name": desired_status}},
        binding.evidence_property: {"rich_text": [{"type": "text", "text": {"content": desired_evidence}}]},
    }

    def _props_present(snap: Dict[str, Any]) -> bool:
        return snap["deciplain_status"] == desired_status and snap["deciplain_evidence"] == desired_evidence

    if _props_present(before):
        report["steps"].append({"effect": "properties", "result": "ALREADY_PRESENT_NO_WRITE"})
    else:
        write_err: Optional[NotionApiError] = None
        try:
            client.update_page_properties(pid, props, effect_key=effect_key)
            report["steps"].append({"effect": "properties", "result": "WRITTEN"})
        except NotionApiError as exc:
            write_err = exc
        if write_err is not None:
            if write_err.status == 403 and write_err.outcome == "FAILED":
                report["steps"].append({"effect": "properties", "result": "BLOCKED_HTTP_403_NO_UPDATE_CAPABILITY",
                                        "notion_request_id": write_err.request_id})
                report["status"] = "BLOCKED — OWNER UI STEP"
                include_comment = False
            elif write_err.outcome != "UNKNOWN":
                raise write_err
            else:
                snap = _writeback_snapshot(client.retrieve_page(pid), binding)
                if not _props_present(snap):
                    raise NotionIntegrationError("WRITEBACK_TEST_UNRECONCILED: outcome unknown and values not present") from write_err
                report["steps"].append({"effect": "properties", "result": "OUTCOME_UNKNOWN_RECONCILED_BY_READBACK"})

    if include_comment:
        marker = f"{COMMENT_MARKER_PREFIX}{effect_key}]"
        text = f"{marker} {WRITEBACK_TEST_LABEL} — Deciplain writeback test comment. No work was planned or executed."

        def _marker_count() -> int:
            return sum(1 for c in client.list_comments(pid) if marker in _plain(c.get("rich_text")))

        try:
            existing = _marker_count()
        except NotionApiError as exc:
            if exc.status != 403:
                raise
            existing = None
            report["steps"].append({"effect": "comment", "result": "SKIPPED_NO_COMMENT_CAPABILITY", "http": 403})
            include_comment = False
        if existing is None:
            pass
        elif existing:
            report["steps"].append({"effect": "comment", "result": "ALREADY_PRESENT_NO_WRITE", "marker_count": existing})
        else:
            try:
                client.create_comment(pid, text, effect_key=effect_key)
                report["steps"].append({"effect": "comment", "result": "WRITTEN"})
            except NotionApiError as exc:
                if exc.outcome != "UNKNOWN":
                    raise
                if _marker_count() < 1:
                    raise NotionIntegrationError("WRITEBACK_TEST_UNRECONCILED: comment outcome unknown, marker absent") from exc
                report["steps"].append({"effect": "comment", "result": "OUTCOME_UNKNOWN_RECONCILED_BY_READBACK"})
        if include_comment:
            report["comment_marker_count_after"] = _marker_count()

    after = _writeback_snapshot(client.retrieve_page(pid), binding)
    report["after"] = after
    body_after = fetch_page_body_text(client, pid)
    protected = ("title", "approval", "native_status", "project_relation", "in_trash")
    report["verification"] = {
        "readback_matches": _props_present(after),
        "protected_fields_unchanged": {k: before[k] == after[k] for k in protected},
        "body_unchanged": body_before == body_after,
        "body_sha256": hashlib.sha256(body_after.encode("utf-8")).hexdigest(),
    }
    if report.get("status") == "BLOCKED — OWNER UI STEP":
        report["verification"]["unchanged_after_block"] = (
            {k: before[k] == after[k] for k in ("deciplain_status", "deciplain_evidence", *protected)}
        )
    report["passed"] = bool(
        report.get("status") != "BLOCKED — OWNER UI STEP"
        and report["verification"]["readback_matches"]
        and all(report["verification"]["protected_fields_unchanged"].values())
        and report["verification"]["body_unchanged"]
        and (not include_comment or report.get("comment_marker_count_after") == 1)
    )
    return report


# ============================================================================ worker wiring


def build_project_notion_sync(
    *,
    store: ProjectStateStore,
    project_id: str,
    boundary: Any,
    execution_mode: str,
    credential_state_root: Path,
    keyring: Optional[Any] = None,
    transport: Optional[httpx.BaseTransport] = None,
    clock_fn: Callable[[], float] = time.time,
) -> Tuple[Optional[NotionProjectSync], str]:
    """Returns (sync, reason). No binding or no token -> (None, reason); the worker then runs exactly as before."""
    if boundary is None:
        return None, "NO_OPERATOR_BOUNDARY"
    binding = NotionStateStore(store).load_active_binding(project_id, boundary=boundary)
    if binding is None:
        return None, "NO_NOTION_BINDING"
    token, src = resolve_notion_token(state_root=credential_state_root, keyring=keyring)
    if not token:
        return None, f"NOTION_CREDENTIAL_{src.upper()}"
    client = NotionApiClient(token, transport=transport)
    return NotionProjectSync(store=store, project_id=project_id, binding=binding, client=client,
                             execution_mode=execution_mode, clock_fn=clock_fn, boundary=boundary), f"NOTION_SYNC_READY:{src}"
