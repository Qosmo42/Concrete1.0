"""Database access helpers shared by the API routes and services.

Secrets never reach the database: headers, query values, bodies and auth configs
are masked before they are written or returned.
"""

from __future__ import annotations

import json
import sqlite3
from typing import Any

from backend.core.config import DEFAULT_HISTORY_BODY_LIMIT
from backend.core.database import utcnow
from backend.core.errors import NotFoundError, ValidationError
from backend.core.security import (
    mask_auth,
    mask_body,
    mask_headers,
    mask_query_items,
    mask_url,
    public_auth,
)
from backend.services.discovery import parse_shape
from backend.services.text import truncate_body, try_parse_json

# ---------------------------------------------------------------------------
# JSON helpers
# ---------------------------------------------------------------------------


def _dumps(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False, default=str)


def _loads(text: Any, default: Any) -> Any:
    if text in (None, ""):
        return default
    if isinstance(text, (dict, list)):
        return text
    try:
        return json.loads(text)
    except (ValueError, TypeError):
        return default


def _escape_like(term: str) -> str:
    return term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


# ---------------------------------------------------------------------------
# Sources
# ---------------------------------------------------------------------------


def source_out(row: sqlite3.Row) -> dict:
    return {
        "id": row["id"],
        "kind": row["kind"],
        "name": row["name"],
        "filename": row["filename"],
        "imported_at": row["imported_at"],
        "item_count": row["item_count"],
        "meta": _loads(row["meta"], {}),
    }


def list_sources(conn: sqlite3.Connection, limit: int = 100) -> list[dict]:
    rows = conn.execute("SELECT * FROM sources ORDER BY imported_at DESC, id DESC LIMIT ?", (limit,)).fetchall()
    return [source_out(row) for row in rows]


def get_source(conn: sqlite3.Connection, source_id: int) -> sqlite3.Row:
    row = conn.execute("SELECT * FROM sources WHERE id = ?", (source_id,)).fetchone()
    if row is None:
        raise NotFoundError(f"Import #{source_id} was not found.")
    return row


def delete_source(conn: sqlite3.Connection, source_id: int) -> dict:
    get_source(conn, source_id)
    count = conn.execute("SELECT COUNT(*) AS n FROM endpoints WHERE source_id = ?", (source_id,)).fetchone()["n"]
    conn.execute("DELETE FROM sources WHERE id = ?", (source_id,))
    return {"deleted_source": source_id, "deleted_endpoints": count}


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------


def insert_endpoint(conn: sqlite3.Connection, source_id: int, record: dict, created_at: str) -> int:
    cursor = conn.execute(
        """
        INSERT INTO endpoints (
            source_id, host, method, path, raw_path, url, query, headers, body, body_type,
            status_code, response_headers, response_body, response_content_type, auth,
            request_shape, response_shape, summary, description, tag, saved, occurrences, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            source_id,
            record["host"],
            record["method"],
            record["path"],
            record["raw_path"],
            record["url"],
            _dumps(record["query"]),
            _dumps(record["headers"]),
            record["body"],
            record["body_type"],
            record["status_code"],
            _dumps(record["response_headers"]),
            record["response_body"],
            record["response_content_type"],
            _dumps(record["auth"]),
            _dumps(record["request_shape"]) if record.get("request_shape") is not None else None,
            _dumps(record["response_shape"]) if record.get("response_shape") is not None else None,
            record["summary"],
            record["description"],
            record["tag"],
            int(record.get("saved", 0)),
            int(record.get("occurrences", 1)),
            created_at,
        ),
    )
    return int(cursor.lastrowid)


def get_endpoint_row(conn: sqlite3.Connection, endpoint_id: int) -> sqlite3.Row:
    row = conn.execute(
        "SELECT e.*, s.kind AS source_kind, s.name AS source_name "
        "FROM endpoints e LEFT JOIN sources s ON s.id = e.source_id WHERE e.id = ?",
        (endpoint_id,),
    ).fetchone()
    if row is None:
        raise NotFoundError(f"Endpoint #{endpoint_id} was not found.")
    return row


def endpoint_summary(row: sqlite3.Row) -> dict:
    auth = _loads(row["auth"], {})
    if not isinstance(auth, dict):
        auth = {}
    return {
        "id": row["id"],
        "source_id": row["source_id"],
        "source_kind": row["source_kind"] if "source_kind" in row.keys() else None,
        "source_name": row["source_name"] if "source_name" in row.keys() else None,
        "host": row["host"],
        "method": row["method"],
        "path": row["path"],
        "url": row["url"],
        "summary": row["summary"],
        "description": row["description"],
        "tag": row["tag"],
        "saved": bool(row["saved"]),
        "occurrences": row["occurrences"],
        "status_code": row["status_code"],
        "response_content_type": row["response_content_type"],
        "auth_scheme": auth.get("scheme", "none"),
        "has_response": bool(row["response_body"]),
        "response_size": len(row["response_body"] or ""),
        "created_at": row["created_at"],
    }


def endpoint_detail(row: sqlite3.Row) -> dict:
    response_body = row["response_body"] or ""
    response_json = try_parse_json(response_body) if response_body.strip()[:1] in ("{", "[") else None
    if isinstance(response_json, (str, int, float, bool)):
        response_json = None
    request_body = row["body"] or ""
    request_json = try_parse_json(request_body) if request_body.strip()[:1] in ("{", "[") else None
    detail = endpoint_summary(row)
    detail.update(
        {
            "raw_path": row["raw_path"],
            "query": _loads(row["query"], []),
            "headers": _loads(row["headers"], []),
            "body": request_body,
            "body_type": row["body_type"],
            "request_json": request_json,
            "response_headers": _loads(row["response_headers"], []),
            "response_body": response_body,
            "response_json": response_json,
            "auth": _loads(row["auth"], {"scheme": "none"}),
            "request_shape": parse_shape(row["request_shape"]),
            "response_shape": parse_shape(row["response_shape"]),
        }
    )
    return detail


def list_endpoints(
    conn: sqlite3.Connection,
    *,
    search: str | None = None,
    host: str | None = None,
    method: str | None = None,
    auth: str | None = None,
    saved: bool | None = None,
    source_id: int | None = None,
    tag: str | None = None,
    limit: int = 200,
    offset: int = 0,
) -> dict:
    where: list[str] = []
    params: list[Any] = []
    if search:
        pattern = f"%{_escape_like(search.strip().lower())}%"
        where.append(
            "(lower(e.url) LIKE ? ESCAPE '\\' OR lower(e.summary) LIKE ? ESCAPE '\\' "
            "OR lower(e.description) LIKE ? ESCAPE '\\' OR lower(e.tag) LIKE ? ESCAPE '\\' "
            "OR lower(e.path) LIKE ? ESCAPE '\\')"
        )
        params.extend([pattern] * 5)
    if host:
        where.append("e.host = ?")
        params.append(host)
    if method:
        where.append("e.method = ?")
        params.append(method.upper())
    if auth:
        where.append("lower(coalesce(json_extract(e.auth, '$.scheme'), 'none')) = ?")
        params.append(auth.lower())
    if saved is not None:
        where.append("e.saved = ?")
        params.append(1 if saved else 0)
    if source_id is not None:
        where.append("e.source_id = ?")
        params.append(source_id)
    if tag:
        where.append("e.tag = ?")
        params.append(tag)
    clause = f"WHERE {' AND '.join(where)}" if where else ""

    total = conn.execute(f"SELECT COUNT(*) AS n FROM endpoints e {clause}", params).fetchone()["n"]
    limit = max(1, min(int(limit), 500))
    offset = max(0, int(offset))
    rows = conn.execute(
        f"SELECT e.*, s.kind AS source_kind, s.name AS source_name FROM endpoints e "
        f"LEFT JOIN sources s ON s.id = e.source_id {clause} "
        f"ORDER BY e.host COLLATE NOCASE, e.path COLLATE NOCASE, e.method, e.id LIMIT ? OFFSET ?",
        [*params, limit, offset],
    ).fetchall()
    return {
        "items": [endpoint_summary(row) for row in rows],
        "total": total,
        "limit": limit,
        "offset": offset,
        "facets": endpoint_facets(conn),
    }


def endpoint_facets(conn: sqlite3.Connection) -> dict:
    hosts: dict[str, int] = {}
    methods: dict[str, int] = {}
    schemes: dict[str, int] = {}
    rows = conn.execute("SELECT host, method, auth FROM endpoints").fetchall()
    for row in rows:
        hosts[row["host"]] = hosts.get(row["host"], 0) + 1
        methods[row["method"]] = methods.get(row["method"], 0) + 1
        auth = _loads(row["auth"], {})
        scheme = auth.get("scheme", "none") if isinstance(auth, dict) else "none"
        schemes[scheme] = schemes.get(scheme, 0) + 1

    def ordered(counts: dict[str, int], key_name: str) -> list[dict]:
        return [
            {key_name: key, "count": count}
            for key, count in sorted(counts.items(), key=lambda pair: (-pair[1], pair[0]))
        ]

    return {
        "hosts": ordered(hosts, "value"),
        "methods": ordered(methods, "value"),
        "auth_schemes": ordered(schemes, "value"),
    }


def update_endpoint(conn: sqlite3.Connection, endpoint_id: int, patch: dict) -> dict:
    get_endpoint_row(conn, endpoint_id)
    sets: list[str] = []
    params: list[Any] = []
    if "saved" in patch and patch["saved"] is not None:
        sets.append("saved = ?")
        params.append(1 if patch["saved"] else 0)
    for field in ("summary", "description", "tag"):
        if patch.get(field) is not None:
            sets.append(f"{field} = ?")
            params.append(str(patch[field]).strip())
    if not sets:
        return endpoint_detail(get_endpoint_row(conn, endpoint_id))
    params.append(endpoint_id)
    conn.execute(f"UPDATE endpoints SET {', '.join(sets)} WHERE id = ?", params)
    return endpoint_detail(get_endpoint_row(conn, endpoint_id))


def delete_endpoint(conn: sqlite3.Connection, endpoint_id: int) -> dict:
    get_endpoint_row(conn, endpoint_id)
    conn.execute("DELETE FROM endpoints WHERE id = ?", (endpoint_id,))
    return {"deleted": endpoint_id}


def endpoint_rows_for_export(
    conn: sqlite3.Connection,
    *,
    endpoint_ids: list[int] | None = None,
    host: str | None = None,
) -> list[sqlite3.Row]:
    if endpoint_ids:
        placeholders = ",".join("?" for _ in endpoint_ids)
        rows = conn.execute(
            f"SELECT e.*, s.kind AS source_kind, s.name AS source_name FROM endpoints e "
            f"LEFT JOIN sources s ON s.id = e.source_id WHERE e.id IN ({placeholders}) "
            f"ORDER BY e.host, e.path, e.method",
            list(endpoint_ids),
        ).fetchall()
        return list(rows)
    if host:
        rows = conn.execute(
            "SELECT e.*, s.kind AS source_kind, s.name AS source_name FROM endpoints e "
            "LEFT JOIN sources s ON s.id = e.source_id WHERE e.host = ? ORDER BY e.path, e.method",
            (host,),
        ).fetchall()
        return list(rows)
    rows = conn.execute(
        "SELECT e.*, s.kind AS source_kind, s.name AS source_name FROM endpoints e "
        "LEFT JOIN sources s ON s.id = e.source_id ORDER BY e.host, e.path, e.method"
    ).fetchall()
    return list(rows)


# ---------------------------------------------------------------------------
# Collections and saved requests
# ---------------------------------------------------------------------------


def _collection_row(conn: sqlite3.Connection, collection_id: int) -> sqlite3.Row:
    row = conn.execute("SELECT * FROM collections WHERE id = ?", (collection_id,)).fetchone()
    if row is None:
        raise NotFoundError(f"Collection #{collection_id} was not found.")
    return row


def collection_out(row: sqlite3.Row, request_count: int | None = None) -> dict:
    data = {
        "id": row["id"],
        "name": row["name"],
        "description": row["description"],
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }
    if request_count is not None:
        data["request_count"] = request_count
    return data


def list_collections(conn: sqlite3.Connection) -> list[dict]:
    rows = conn.execute(
        "SELECT c.*, (SELECT COUNT(*) FROM saved_requests r WHERE r.collection_id = c.id) AS request_count "
        "FROM collections c ORDER BY c.name COLLATE NOCASE"
    ).fetchall()
    return [collection_out(row, row["request_count"]) for row in rows]


def create_collection(conn: sqlite3.Connection, name: str, description: str = "") -> dict:
    now = utcnow()
    try:
        cursor = conn.execute(
            "INSERT INTO collections (name, description, created_at, updated_at) VALUES (?, ?, ?, ?)",
            (name.strip(), description.strip(), now, now),
        )
    except sqlite3.IntegrityError as exc:
        raise ValidationError(f"A collection named '{name.strip()}' already exists.") from exc
    return collection_out(_collection_row(conn, int(cursor.lastrowid)), 0)


def update_collection(conn: sqlite3.Connection, collection_id: int, *, name: str | None, description: str | None) -> dict:
    row = _collection_row(conn, collection_id)
    new_name = row["name"] if name is None else name.strip()
    new_description = row["description"] if description is None else description.strip()
    try:
        conn.execute(
            "UPDATE collections SET name = ?, description = ?, updated_at = ? WHERE id = ?",
            (new_name, new_description, utcnow(), collection_id),
        )
    except sqlite3.IntegrityError as exc:
        raise ValidationError(f"A collection named '{new_name}' already exists.") from exc
    count = conn.execute("SELECT COUNT(*) AS n FROM saved_requests WHERE collection_id = ?", (collection_id,)).fetchone()["n"]
    return collection_out(_collection_row(conn, collection_id), count)


def delete_collection(conn: sqlite3.Connection, collection_id: int) -> dict:
    _collection_row(conn, collection_id)
    conn.execute("DELETE FROM collections WHERE id = ?", (collection_id,))
    return {"deleted": collection_id}


def saved_request_out(row: sqlite3.Row) -> dict:
    return {
        "id": row["id"],
        "collection_id": row["collection_id"],
        "name": row["name"],
        "method": row["method"],
        "url": row["url"],
        "headers": _loads(row["headers"], []),
        "query": _loads(row["query"], []),
        "body": row["body"],
        "body_type": row["body_type"],
        "auth": _loads(row["auth"], {"type": "none"}),
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def get_collection_detail(conn: sqlite3.Connection, collection_id: int) -> dict:
    row = _collection_row(conn, collection_id)
    request_rows = conn.execute(
        "SELECT * FROM saved_requests WHERE collection_id = ? ORDER BY name COLLATE NOCASE, id",
        (collection_id,),
    ).fetchall()
    data = collection_out(row, len(request_rows))
    data["requests"] = [saved_request_out(request_row) for request_row in request_rows]
    return data


def get_saved_request_row(conn: sqlite3.Connection, collection_id: int, request_id: int) -> sqlite3.Row:
    row = conn.execute(
        "SELECT * FROM saved_requests WHERE id = ? AND collection_id = ?", (request_id, collection_id)
    ).fetchone()
    if row is None:
        raise NotFoundError(f"Saved request #{request_id} was not found in collection #{collection_id}.")
    return row


def _sanitised_request(spec: Any) -> dict:
    """Mask secrets so that saved requests never hold usable credentials."""
    headers = mask_headers([h.model_dump() for h in spec.headers if h.key.strip()])
    query = mask_query_items([q.model_dump() for q in spec.query if q.key.strip()])
    body_type = spec.body_type if (spec.body or "").strip() else "none"
    body = truncate_body(mask_body(spec.body or ""))
    url = mask_url(spec.url.strip())
    name = (spec.name or "").strip() or f"{spec.method} {url}"
    return {
        "name": name[:120],
        "method": spec.method,
        "url": url,
        "headers": _dumps(headers),
        "query": _dumps(query),
        "body": body,
        "body_type": body_type,
        "auth": _dumps(public_auth(spec.auth.model_dump())),
    }


def add_saved_request(conn: sqlite3.Connection, collection_id: int, spec: Any) -> dict:
    _collection_row(conn, collection_id)
    data = _sanitised_request(spec)
    now = utcnow()
    cursor = conn.execute(
        "INSERT INTO saved_requests (collection_id, name, method, url, headers, query, body, body_type, auth, created_at, updated_at) "
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (
            collection_id,
            data["name"],
            data["method"],
            data["url"],
            data["headers"],
            data["query"],
            data["body"],
            data["body_type"],
            data["auth"],
            now,
            now,
        ),
    )
    conn.execute("UPDATE collections SET updated_at = ? WHERE id = ?", (now, collection_id))
    return saved_request_out(get_saved_request_row(conn, collection_id, int(cursor.lastrowid)))


def update_saved_request(conn: sqlite3.Connection, collection_id: int, request_id: int, spec: Any) -> dict:
    get_saved_request_row(conn, collection_id, request_id)
    data = _sanitised_request(spec)
    now = utcnow()
    conn.execute(
        "UPDATE saved_requests SET name = ?, method = ?, url = ?, headers = ?, query = ?, body = ?, body_type = ?, auth = ?, updated_at = ? "
        "WHERE id = ? AND collection_id = ?",
        (
            data["name"],
            data["method"],
            data["url"],
            data["headers"],
            data["query"],
            data["body"],
            data["body_type"],
            data["auth"],
            now,
            request_id,
            collection_id,
        ),
    )
    conn.execute("UPDATE collections SET updated_at = ? WHERE id = ?", (now, collection_id))
    return saved_request_out(get_saved_request_row(conn, collection_id, request_id))


def delete_saved_request(conn: sqlite3.Connection, collection_id: int, request_id: int) -> dict:
    get_saved_request_row(conn, collection_id, request_id)
    conn.execute("DELETE FROM saved_requests WHERE id = ? AND collection_id = ?", (request_id, collection_id))
    conn.execute("UPDATE collections SET updated_at = ? WHERE id = ?", (utcnow(), collection_id))
    return {"deleted": request_id}


# ---------------------------------------------------------------------------
# History
# ---------------------------------------------------------------------------


def history_out(row: sqlite3.Row, *, detail: bool = False) -> dict:
    data = {
        "id": row["id"],
        "method": row["method"],
        "url": row["url"],
        "status_code": row["status_code"],
        "duration_ms": round(float(row["duration_ms"] or 0), 2),
        "size_bytes": row["size_bytes"],
        "error": row["error"],
        "created_at": row["created_at"],
        "ok": row["error"] is None and row["status_code"] is not None,
    }
    if detail:
        data.update(
            {
                "request": _loads(row["request"], {}),
                "response_headers": _loads(row["response_headers"], []),
                "response_body": row["response_body"],
                "response_content_type": row["response_content_type"],
            }
        )
    return data


def insert_history(
    conn: sqlite3.Connection,
    *,
    method: str,
    url: str,
    request_snapshot: dict,
    status_code: int | None,
    duration_ms: float,
    size_bytes: int,
    response_headers: list[dict] | None,
    response_body: str | None,
    response_content_type: str,
    error: str | None = None,
) -> int:
    cursor = conn.execute(
        "INSERT INTO history (method, url, status_code, duration_ms, size_bytes, request, response_headers, response_body, "
        "response_content_type, error, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (
            method,
            mask_url(url),
            status_code,
            round(float(duration_ms), 2),
            int(size_bytes),
            _dumps(request_snapshot),
            _dumps(mask_headers(response_headers or [])),
            truncate_body(response_body or "", DEFAULT_HISTORY_BODY_LIMIT),
            response_content_type or "",
            error,
            utcnow(),
        ),
    )
    return int(cursor.lastrowid)


def list_history(conn: sqlite3.Connection, limit: int = 50, offset: int = 0) -> dict:
    limit = max(1, min(int(limit), 200))
    offset = max(0, int(offset))
    total = conn.execute("SELECT COUNT(*) AS n FROM history").fetchone()["n"]
    rows = conn.execute(
        "SELECT * FROM history ORDER BY id DESC LIMIT ? OFFSET ?", (limit, offset)
    ).fetchall()
    return {"items": [history_out(row) for row in rows], "total": total, "limit": limit, "offset": offset}


def get_history_row(conn: sqlite3.Connection, history_id: int) -> sqlite3.Row:
    row = conn.execute("SELECT * FROM history WHERE id = ?", (history_id,)).fetchone()
    if row is None:
        raise NotFoundError(f"History entry #{history_id} was not found.")
    return row


def delete_history_entry(conn: sqlite3.Connection, history_id: int) -> dict:
    get_history_row(conn, history_id)
    conn.execute("DELETE FROM history WHERE id = ?", (history_id,))
    return {"deleted": history_id}


def clear_history(conn: sqlite3.Connection) -> dict:
    count = conn.execute("SELECT COUNT(*) AS n FROM history").fetchone()["n"]
    conn.execute("DELETE FROM history")
    return {"deleted": count}


def history_request_snapshot(spec: Any) -> dict:
    """Masked snapshot of a request for storage alongside a history entry."""
    return {
        "headers": mask_headers([h.model_dump() for h in spec.headers if h.key]),
        "query": mask_query_items([q.model_dump() for q in spec.query if q.key]),
        "body": mask_body(spec.body or "") if spec.body_type != "none" else "",
        "body_type": spec.body_type if spec.body else "none",
        "auth": public_auth(spec.auth.model_dump()),
    }


__all__ = [name for name in dir() if not name.startswith("_")]
