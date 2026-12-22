from __future__ import annotations

import sqlite3
from contextlib import closing
from uuid import UUID, uuid4

import httpx
from sqlalchemy.engine import make_url

from app.core.config import Settings
from tests.conftest import Identity
from tests.helpers import assert_success, sha256

EMBEDDING_MODEL = "test-embedding-v1"
QUERY_VECTOR = [1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0]


def _create_index(
    client: httpx.Client,
    *,
    api_prefix: str,
    identity: Identity,
    object_id: UUID,
    project_id: UUID | None,
    classification: str,
    source_content_hash: str,
    vector: list[float] | None = None,
) -> dict[str, object]:
    vector = vector or QUERY_VECTOR
    return assert_success(
        client.post(
            f"{api_prefix}/knowledge-indexes",
            headers=identity.owner_headers(),
            json={
                "object_id": str(object_id),
                "object_version": 1,
                "chunk_index": 0,
                "object_type": "meeting_note",
                "project_id": str(project_id) if project_id else None,
                "classification": classification,
                "source_ref": f"cipher://sources/{object_id}",
                "source_locator": {"section": "summary"},
                "source_content_hash": source_content_hash,
                "encrypted_content_ref": f"cipher://knowledge/{object_id}",
                "encrypted_content_version_id": "v1",
                "embedding": vector,
                "embedding_model": EMBEDDING_MODEL,
                "metadata": {"kind": "encrypted_chunk"},
            },
        ),
        201,
    )


def _search_payload(project_id: UUID | None) -> dict[str, object]:
    return {
        "query": "项目进度",
        "project_id": str(project_id) if project_id else None,
        "top_k": 20,
        "query_embedding": QUERY_VECTOR,
        "embedding_model": EMBEDDING_MODEL,
        "filters": {},
        "authorization_decision_id": str(uuid4()),
    }


def test_search_only_returns_indexed_formal_knowledge(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
) -> None:
    l3_project_a = _create_index(
        client,
        api_prefix=api_prefix,
        identity=identity,
        object_id=uuid4(),
        project_id=identity.project_a_id,
        classification="L3",
        source_content_hash=sha256("L3 secret"),
    )
    l1_project_a = _create_index(
        client,
        api_prefix=api_prefix,
        identity=identity,
        object_id=uuid4(),
        project_id=identity.project_a_id,
        classification="L1",
        source_content_hash=sha256("project A"),
    )
    l1_project_b = _create_index(
        client,
        api_prefix=api_prefix,
        identity=identity,
        object_id=uuid4(),
        project_id=identity.project_b_id,
        classification="L1",
        source_content_hash=sha256("project B"),
    )

    member_headers = identity.project_member_headers(identity.project_a_id)
    project_a_results = assert_success(
        client.post(
            f"{api_prefix}/search",
            headers=member_headers,
            json=_search_payload(identity.project_a_id),
        )
    )
    assert project_a_results["hits"] == []

    wrong_project_results = assert_success(
        client.post(
            f"{api_prefix}/search",
            headers=member_headers,
            json=_search_payload(identity.project_b_id),
        )
    )
    assert wrong_project_results["hits"] == []

    implicit_scope_results = assert_success(
        client.post(
            f"{api_prefix}/search",
            headers=member_headers,
            json=_search_payload(None),
        )
    )
    assert implicit_scope_results["hits"] == []

    assert l3_project_a["id"]
    assert l1_project_a["id"]
    assert l1_project_b["id"]


def test_qa_retrieves_server_side_and_rejects_client_supplied_contexts(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
    settings: Settings,
) -> None:
    sentinel = "PKB_PLAINTEXT_SENTINEL_QA_20260729"
    base_payload = {
        "question": "项目 Alpha 的验收日期是什么时候？",
        "project_id": str(identity.project_a_id),
        "authorization_decision_id": str(uuid4()),
        "provider_policy": "private_only",
        "query_embedding": QUERY_VECTOR,
        "embedding_model": EMBEDDING_MODEL,
        "filters": {},
    }

    insufficient = assert_success(
        client.post(
            f"{api_prefix}/qa",
            headers=identity.owner_headers(),
            json=base_payload,
        )
    )
    assert insufficient["insufficient_evidence"] is True
    assert insufficient["citations"] == []
    assert insufficient["confidence"] == 0.0
    assert insufficient["answer"] == "未找到可靠知识"

    injected_context_response = client.post(
        f"{api_prefix}/qa",
        headers=identity.owner_headers(),
        json={
            **base_payload,
            "contexts": [
                {
                    "knowledge_index_id": str(uuid4()),
                    "content": sentinel,
                    "content_sha256": sha256(sentinel),
                }
            ],
        },
    )
    assert injected_context_response.status_code == 422

    database_path = make_url(settings.database_url).database
    assert database_path is not None
    with closing(sqlite3.connect(database_path)) as connection:
        database_dump = "\n".join(connection.iterdump())
    assert sentinel not in database_dump
