from __future__ import annotations

from uuid import uuid4

import httpx

from tests.conftest import Identity
from tests.helpers import assert_error, assert_success, sha256


def _create_upload(
    client: httpx.Client,
    *,
    api_prefix: str,
    identity: Identity,
    meeting_id: str,
    idempotency_key: str,
    part_count: int,
    total_size: int,
    package_hash: str,
) -> dict[str, object]:
    return assert_success(
        client.post(
            f"{api_prefix}/uploads",
            headers={
                **identity.owner_headers(),
                "Idempotency-Key": idempotency_key,
            },
            json={
                "meeting_id": meeting_id,
                "asset_kind": "audio",
                "expected_part_count": part_count,
                "expected_size_bytes": total_size,
                "expected_ciphertext_sha256": package_hash,
                "object_key": f"vault/{identity.vault_id}/audio/{idempotency_key}",
            },
        ),
        201,
    )


def _complete_part(
    client: httpx.Client,
    *,
    api_prefix: str,
    identity: Identity,
    upload_id: str,
    part_number: int,
    size_bytes: int,
    part_hash: str,
    etag: str,
) -> dict[str, object]:
    return assert_success(
        client.post(
            f"{api_prefix}/uploads/{upload_id}/parts/{part_number}/complete",
            headers=identity.owner_headers(),
            json={
                "size_bytes": size_bytes,
                "sha256": part_hash,
                "etag": etag,
            },
        )
    )


def _freeze_payload(
    *,
    parts: list[dict[str, object]],
    total_size: int,
    package_hash: str,
) -> dict[str, object]:
    return {
        "parts": parts,
        "total_size_bytes": total_size,
        "ciphertext_sha256": package_hash,
        "object_version_id": "object-version-test-001",
    }


def test_meeting_upload_freeze_is_complete_idempotent_and_immutable(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
) -> None:
    meeting_id = str(sealed_meeting["id"])
    status = assert_success(
        client.get(
            f"{api_prefix}/meetings/{meeting_id}/status",
            headers=identity.owner_headers(),
        )
    )
    assert status["capture_state"] == "sealed"
    assert status["sync_state"] == "pending"
    assert status["ingest_status"] == "captured"

    package_hash = sha256("encrypted-package")
    upload = _create_upload(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=meeting_id,
        idempotency_key="upload-workflow-0001",
        part_count=2,
        total_size=30,
        package_hash=package_hash,
    )
    assert upload["status"] == "open"

    part_1 = {
        "part_number": 1,
        "size_bytes": 10,
        "sha256": sha256("encrypted-part-1"),
        "etag": "etag-part-1",
    }
    part_2 = {
        "part_number": 2,
        "size_bytes": 20,
        "sha256": sha256("encrypted-part-2"),
        "etag": "etag-part-2",
    }
    saved_part = _complete_part(
        client,
        api_prefix=api_prefix,
        identity=identity,
        upload_id=str(upload["id"]),
        part_number=1,
        size_bytes=10,
        part_hash=str(part_1["sha256"]),
        etag=str(part_1["etag"]),
    )

    incomplete_response = client.post(
        f"{api_prefix}/uploads/{upload['id']}/freeze",
        headers=identity.owner_headers(),
        json=_freeze_payload(
            parts=[part_1],
            total_size=10,
            package_hash=package_hash,
        ),
    )
    assert_error(incomplete_response, 409, "UPLOAD_PARTS_INCOMPLETE")

    duplicate_part = _complete_part(
        client,
        api_prefix=api_prefix,
        identity=identity,
        upload_id=str(upload["id"]),
        part_number=1,
        size_bytes=10,
        part_hash=str(part_1["sha256"]),
        etag=str(part_1["etag"]),
    )
    assert duplicate_part["id"] == saved_part["id"]

    _complete_part(
        client,
        api_prefix=api_prefix,
        identity=identity,
        upload_id=str(upload["id"]),
        part_number=2,
        size_bytes=20,
        part_hash=str(part_2["sha256"]),
        etag=str(part_2["etag"]),
    )
    freeze_payload = _freeze_payload(
        parts=[part_1, part_2],
        total_size=30,
        package_hash=package_hash,
    )
    frozen = assert_success(
        client.post(
            f"{api_prefix}/uploads/{upload['id']}/freeze",
            headers=identity.owner_headers(),
            json=freeze_payload,
        )
    )
    assert frozen["status"] == "frozen"
    assert frozen["manifest_sha256"]
    assert frozen["frozen_at"]

    repeated_freeze = assert_success(
        client.post(
            f"{api_prefix}/uploads/{upload['id']}/freeze",
            headers=identity.owner_headers(),
            json=freeze_payload,
        )
    )
    assert repeated_freeze["id"] == frozen["id"]
    assert repeated_freeze["manifest_sha256"] == frozen["manifest_sha256"]

    mutation_response = client.post(
        f"{api_prefix}/uploads/{upload['id']}/parts/1/complete",
        headers=identity.owner_headers(),
        json={
            "size_bytes": 11,
            "sha256": sha256("replacement"),
            "etag": "replacement-etag",
        },
    )
    assert_error(mutation_response, 409, "UPLOAD_FROZEN")

    frozen_meeting_status = assert_success(
        client.get(
            f"{api_prefix}/meetings/{meeting_id}/status",
            headers=identity.owner_headers(),
        )
    )
    assert frozen_meeting_status["sync_state"] == "frozen"


def test_processing_task_requires_frozen_input_is_idempotent_and_claimable(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
) -> None:
    meeting_id = str(sealed_meeting["id"])
    package_hash = sha256("single-part-package")
    upload = _create_upload(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=meeting_id,
        idempotency_key="upload-task-flow-0001",
        part_count=1,
        total_size=17,
        package_hash=package_hash,
    )
    authorization_decision_id = str(uuid4())
    task_payload = {
        "task_type": "compile_meeting",
        "meeting_id": meeting_id,
        "input_upload_id": str(upload["id"]),
        "authorization_decision_id": authorization_decision_id,
        "provider_policy": "private_only",
        "operations": ["transcribe", "summarize"],
        "metadata": {"input_kind": "encrypted_audio"},
        "priority": 5,
        "max_attempts": 3,
    }

    open_input_response = client.post(
        f"{api_prefix}/processing-tasks",
        headers={
            **identity.owner_headers(),
            "Idempotency-Key": "processing-task-open-0001",
        },
        json=task_payload,
    )
    assert_error(open_input_response, 409, "UPLOAD_NOT_FROZEN")

    part = {
        "part_number": 1,
        "size_bytes": 17,
        "sha256": sha256("single-part"),
        "etag": "single-part-etag",
    }
    _complete_part(
        client,
        api_prefix=api_prefix,
        identity=identity,
        upload_id=str(upload["id"]),
        part_number=1,
        size_bytes=17,
        part_hash=str(part["sha256"]),
        etag=str(part["etag"]),
    )
    client.post(
        f"{api_prefix}/uploads/{upload['id']}/freeze",
        headers=identity.owner_headers(),
        json=_freeze_payload(
            parts=[part],
            total_size=17,
            package_hash=package_hash,
        ),
    )

    task_headers = {
        **identity.owner_headers(),
        "Idempotency-Key": "processing-task-frozen-0001",
    }
    task = assert_success(
        client.post(
            f"{api_prefix}/processing-tasks",
            headers=task_headers,
            json=task_payload,
        ),
        202,
    )
    duplicate_task = assert_success(
        client.post(
            f"{api_prefix}/processing-tasks",
            headers=task_headers,
            json=task_payload,
        ),
        202,
    )
    assert duplicate_task["id"] == task["id"]
    assert task["status"] == "queued"
    assert task["attempt"] == 0
    assert task["input_snapshot_hash"]

    claimed = assert_success(
        client.post(
            f"{api_prefix}/processing-tasks/internal/claim",
            headers=identity.worker_headers(worker_name="worker-claim-0001"),
            json={"lease_seconds": 60},
        )
    )
    assert claimed["id"] == task["id"]
    assert claimed["status"] == "running"
    assert claimed["attempt"] == 1
    assert claimed["lease_owner"] == "worker-claim-0001"

    no_more_tasks = assert_success(
        client.post(
            f"{api_prefix}/processing-tasks/internal/claim",
            headers=identity.worker_headers(worker_name="worker-claim-0002"),
            json={"lease_seconds": 60},
        )
    )
    assert no_more_tasks is None

    result_payload = {
        "kind": "summary",
        "artifact_ref": f"cipher://results/{task['id']}",
        "artifact_version_id": "result-version-001",
        "ciphertext_sha256": sha256("encrypted-result"),
        "artifact_size_bytes": 2048,
        "source_citations": [
            {
                "source_id": meeting_id,
                "source_type": "meeting_audio",
                "meeting_id": meeting_id,
                "locator": {"start_ms": 0, "end_ms": 5_000},
                "source_content_hash": package_hash,
                "classification": "L2",
            }
        ],
        "overall_confidence": 0.92,
        "requires_review": True,
        "ai_generated_fields": ["summary"],
        "model_provider": "test-provider",
        "model_name": "test-model",
        "prompt_version": "v1",
    }
    worker_headers = identity.worker_headers(worker_name="worker-claim-0001")
    result = assert_success(
        client.post(
            f"{api_prefix}/processing-tasks/{task['id']}/results",
            headers=worker_headers,
            json=result_payload,
        ),
        201,
    )
    assert result["status"] == "needs_review"
    assert result["requires_review"] is True
    assert result["source_citations"][0]["meeting_id"] == meeting_id

    duplicate_result = assert_success(
        client.post(
            f"{api_prefix}/processing-tasks/{task['id']}/results",
            headers=worker_headers,
            json=result_payload,
        ),
        201,
    )
    assert duplicate_result["id"] == result["id"]

    needs_review = assert_success(
        client.get(
            f"{api_prefix}/meetings/{meeting_id}/status",
            headers=identity.owner_headers(),
        )
    )
    assert needs_review["ingest_status"] == "needs_review"
    assert needs_review["requires_review"] is True
    assert needs_review["latest_task"]["status"] == "succeeded"

    approved = assert_success(
        client.post(
            f"{api_prefix}/results/{result['id']}/confirm",
            headers=identity.owner_headers(),
        )
    )
    assert approved["status"] == "approved"
    assert approved["reviewed_by"] == str(identity.owner_id)
    assert approved["reviewed_at"]

    compiled = assert_success(
        client.get(
            f"{api_prefix}/meetings/{meeting_id}/status",
            headers=identity.owner_headers(),
        )
    )
    assert compiled["ingest_status"] == "compiled"
    assert compiled["requires_review"] is False
