"""API Explorer endpoints: search, filter, inspect and annotate discovered endpoints."""

from __future__ import annotations

import sqlite3

from fastapi import APIRouter, Depends, Query

from backend.core.database import get_db
from backend.schemas.api import EndpointPatch
from backend.services import store

router = APIRouter()


@router.get("/endpoints")
def list_endpoints(
    search: str | None = Query(default=None, max_length=200),
    host: str | None = Query(default=None, max_length=255),
    method: str | None = Query(default=None, max_length=10),
    auth: str | None = Query(default=None, max_length=30),
    saved: bool | None = Query(default=None),
    source_id: int | None = Query(default=None),
    tag: str | None = Query(default=None, max_length=60),
    limit: int = Query(default=200, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    conn: sqlite3.Connection = Depends(get_db),
) -> dict:
    return store.list_endpoints(
        conn,
        search=search,
        host=host,
        method=method,
        auth=auth,
        saved=saved,
        source_id=source_id,
        tag=tag,
        limit=limit,
        offset=offset,
    )


@router.get("/endpoints/{endpoint_id}")
def get_endpoint(endpoint_id: int, conn: sqlite3.Connection = Depends(get_db)) -> dict:
    return store.endpoint_detail(store.get_endpoint_row(conn, endpoint_id))


@router.patch("/endpoints/{endpoint_id}")
def patch_endpoint(
    endpoint_id: int, patch: EndpointPatch, conn: sqlite3.Connection = Depends(get_db)
) -> dict:
    return store.update_endpoint(conn, endpoint_id, patch.model_dump(exclude_unset=True))


@router.delete("/endpoints/{endpoint_id}")
def remove_endpoint(endpoint_id: int, conn: sqlite3.Connection = Depends(get_db)) -> dict:
    return store.delete_endpoint(conn, endpoint_id)
