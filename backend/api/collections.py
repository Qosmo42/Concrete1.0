"""Collections endpoints: organise saved requests."""

from __future__ import annotations

import sqlite3

from fastapi import APIRouter, Depends

from backend.core.database import get_db
from backend.schemas.api import CollectionIn, CollectionPatch, SavedRequestIn
from backend.services import store

router = APIRouter()


@router.get("/collections")
def list_collections(conn: sqlite3.Connection = Depends(get_db)) -> dict:
    return {"items": store.list_collections(conn)}


@router.post("/collections", status_code=201)
def create_collection(payload: CollectionIn, conn: sqlite3.Connection = Depends(get_db)) -> dict:
    return store.create_collection(conn, payload.name, payload.description)


@router.get("/collections/{collection_id}")
def get_collection(collection_id: int, conn: sqlite3.Connection = Depends(get_db)) -> dict:
    return store.get_collection_detail(conn, collection_id)


@router.patch("/collections/{collection_id}")
def patch_collection(
    collection_id: int, payload: CollectionPatch, conn: sqlite3.Connection = Depends(get_db)
) -> dict:
    return store.update_collection(
        conn, collection_id, name=payload.name, description=payload.description
    )


@router.delete("/collections/{collection_id}")
def remove_collection(collection_id: int, conn: sqlite3.Connection = Depends(get_db)) -> dict:
    return store.delete_collection(conn, collection_id)


@router.post("/collections/{collection_id}/requests", status_code=201)
def add_request(
    collection_id: int, payload: SavedRequestIn, conn: sqlite3.Connection = Depends(get_db)
) -> dict:
    return store.add_saved_request(conn, collection_id, payload)


@router.put("/collections/{collection_id}/requests/{request_id}")
def update_request(
    collection_id: int,
    request_id: int,
    payload: SavedRequestIn,
    conn: sqlite3.Connection = Depends(get_db),
) -> dict:
    return store.update_saved_request(conn, collection_id, request_id, payload)


@router.delete("/collections/{collection_id}/requests/{request_id}")
def remove_request(
    collection_id: int, request_id: int, conn: sqlite3.Connection = Depends(get_db)
) -> dict:
    return store.delete_saved_request(conn, collection_id, request_id)
