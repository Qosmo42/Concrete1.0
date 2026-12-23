"""Import Center endpoints: upload documents and manage import history."""

from __future__ import annotations

import sqlite3

from fastapi import APIRouter, Depends

from backend.core.database import get_db
from backend.schemas.api import ImportIn
from backend.services import store
from backend.services.importer import import_document

router = APIRouter()


@router.post("/imports", status_code=201)
def create_import(payload: ImportIn, conn: sqlite3.Connection = Depends(get_db)) -> dict:
    return import_document(conn, payload.kind, payload.filename, payload.content)


@router.get("/imports")
def list_imports(conn: sqlite3.Connection = Depends(get_db)) -> dict:
    return {"items": store.list_sources(conn)}


@router.delete("/imports/{source_id}")
def delete_import(source_id: int, conn: sqlite3.Connection = Depends(get_db)) -> dict:
    return store.delete_source(conn, source_id)
