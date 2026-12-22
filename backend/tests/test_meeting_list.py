from __future__ import annotations

import asyncio
import hashlib
import struct
from typing import Any
from uuid import UUID

import httpx
import sqlalchemy as sa
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.main import create_app
from app.models.enums import CaptureState, IngestStatus, SyncState
from app.models.meeting import Meeting
from tests.conftest import Identity
from tests.helpers import assert_success


def _create_meeting(
    client: httpx.Client,
    *,
    api_prefix: str,
    identity: Identity,
    started_at: str,
    project_id: UUID | None = None,
    classification: str = "L1",
    ended: bool = False,
) -> dict[str, Any]:
    ended_at = None
    if ended:
        ended_at = started_at.replace("09:00:00", "10:00:00")
    return assert_success(
        client.post(
            f"{api_prefix}/meetings",
            headers=identity.owner_headers(),
            json={
                "project_id": str(project_id) if project_id else None,
                "source_type": "meeting",
                "started_at": started_at,
                "ended_at": ended_at,
                "source_timezone": "Asia/Shanghai",
                "classification": classification,
                "capture_device_id": "meeting-list-test",
                "client_version": "1.0.0",
                "participants": [],
            },
        ),
        201,
    )


def _list(
    client: httpx.Client,
    *,
    api_prefix: str,
    headers: dict[str, str],
    **params: object,
) -> dict[str, Any]:
    return assert_success(
        client.get(
            f"{api_prefix}/meetings",
            headers=headers,
            params=params,
        )
    )


def test_meeting_list_first_and_following_pages(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
) -> None:
    created = [
        _create_meeting(
            client,
            api_prefix=api_prefix,
            identity=identity,
            project_id=identity.project_a_id,
            started_at=f"2026-08-0{day}T09:00:00+08:00",
        )
        for day in (1, 2, 3)
    ]

    first = _list(
        client,
        api_prefix=api_prefix,
        headers=identity.owner_headers(),
        limit=2,
    )
    assert [item["id"] for item in first["items"]] == [
        created[2]["id"],
        created[1]["id"],
    ]
    assert first["next_cursor"]

    following = _list(
        client,
        api_prefix=api_prefix,
        headers=identity.owner_headers(),
        limit=2,
        cursor=first["next_cursor"],
    )
    assert [item["id"] for item in following["items"]] == [created[0]["id"]]
    assert following["next_cursor"] is None


def test_meeting_list_same_time_has_stable_id_order(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
) -> None:
    created = [
        _create_meeting(
            client,
            api_prefix=api_prefix,
            identity=identity,
            project_id=identity.project_a_id,
            started_at="2026-08-04T09:00:00+08:00",
        )
        for _ in range(3)
    ]
    expected = [
        str(value)
        for value in sorted(
            (UUID(item["id"]) for item in created),
            reverse=True,
        )
    ]

    actual: list[str] = []
    cursor: str | None = None
    for _ in range(3):
        page = _list(
            client,
            api_prefix=api_prefix,
            headers=identity.owner_headers(),
            limit=1,
            **({"cursor": cursor} if cursor else {}),
        )
        actual.append(page["items"][0]["id"])
        cursor = page["next_cursor"]

    assert actual == expected
    assert cursor is None


def test_meeting_list_filters_project_and_classification_in_database(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
) -> None:
    allowed = _create_meeting(
        client,
        api_prefix=api_prefix,
        identity=identity,
        project_id=identity.project_a_id,
        started_at="2026-08-05T09:00:00+08:00",
        classification="L1",
    )
    _create_meeting(
        client,
        api_prefix=api_prefix,
        identity=identity,
        project_id=identity.project_b_id,
        started_at="2026-08-05T10:00:00+08:00",
        classification="L1",
    )
    _create_meeting(
        client,
        api_prefix=api_prefix,
        identity=identity,
        project_id=identity.project_a_id,
        started_at="2026-08-05T11:00:00+08:00",
        classification="L2",
    )
    _create_meeting(
        client,
        api_prefix=api_prefix,
        identity=identity,
        project_id=identity.project_a_id,
        started_at="2026-08-05T12:00:00+08:00",
        classification="L3",
    )

    member_page = _list(
        client,
        api_prefix=api_prefix,
        headers=identity.project_member_headers(identity.project_a_id),
    )
    assert [item["id"] for item in member_page["items"]] == [allowed["id"]]

    cross_project = _list(
        client,
        api_prefix=api_prefix,
        headers=identity.project_member_headers(identity.project_a_id),
        project_id=str(identity.project_b_id),
    )
    assert cross_project == {"items": [], "next_cursor": None}

    owner_page = _list(
        client,
        api_prefix=api_prefix,
        headers=identity.owner_headers(),
    )
    assert all(item["classification"] != "L3" for item in owner_page["items"])
    l1_page = _list(
        client,
        api_prefix=api_prefix,
        headers=identity.owner_headers(),
        classification="L1",
    )
    assert {item["classification"] for item in l1_page["items"]} == {"L1"}


def test_meeting_list_status_filters(
    client: httpx.Client,
    app: FastAPI,
    api_prefix: str,
    identity: Identity,
) -> None:
    target = _create_meeting(
        client,
        api_prefix=api_prefix,
        identity=identity,
        project_id=identity.project_a_id,
        started_at="2026-08-06T09:00:00+08:00",
        ended=True,
    )
    _create_meeting(
        client,
        api_prefix=api_prefix,
        identity=identity,
        project_id=identity.project_a_id,
        started_at="2026-08-06T11:00:00+08:00",
    )

    async def update_states() -> None:
        async with app.state.database.transaction() as session:
            await session.execute(
                sa.update(Meeting)
                .where(Meeting.id == UUID(target["id"]))
                .values(
                    sync_state=SyncState.FROZEN,
                    ingest_status=IngestStatus.NEEDS_REVIEW,
                )
            )

    asyncio.run(update_states())
    page = _list(
        client,
        api_prefix=api_prefix,
        headers=identity.owner_headers(),
        capture_state=CaptureState.SEALED.value,
        sync_state=SyncState.FROZEN.value,
        ingest_status=IngestStatus.NEEDS_REVIEW.value,
    )

    assert [item["id"] for item in page["items"]] == [target["id"]]
    assert page["items"][0]["requires_review"] is True


def test_meeting_list_returns_audio_count_and_latest_task(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
) -> None:
    meeting = _create_meeting(
        client,
        api_prefix=api_prefix,
        identity=identity,
        project_id=identity.project_a_id,
        started_at="2026-08-07T09:00:00+08:00",
        ended=True,
    )
    payload = b"\x00\x00" * 8
    wav = (
        b"RIFF"
        + struct.pack("<I", 36 + len(payload))
        + b"WAVEfmt "
        + struct.pack("<IHHIIHH", 16, 1, 1, 16_000, 32_000, 2, 16)
        + b"data"
        + struct.pack("<I", len(payload))
        + payload
    )
    headers = identity.owner_headers()
    headers["Idempotency-Key"] = "meeting-list-audio-0001"
    upload = client.post(
        f"{api_prefix}/meetings/{meeting['id']}/audio",
        headers=headers,
        data={"sha256": hashlib.sha256(wav).hexdigest()},
        files={"file": ("list.wav", wav, "audio/wav")},
    )
    uploaded = assert_success(upload, 201)
    assert uploaded["audio"]["duration_ms"] > 0

    page = _list(
        client,
        api_prefix=api_prefix,
        headers=identity.owner_headers(),
        project_id=str(identity.project_a_id),
    )
    item = next(item for item in page["items"] if item["id"] == meeting["id"])
    assert item["audio_count"] == 1
    assert item["latest_task"]["task_type"] == "transcribe"
    assert item["latest_task"]["status"] == "queued"
    assert item["display_status"] == "queued"
    assert item["requires_review"] is False


def test_meeting_list_empty_page(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
) -> None:
    page = _list(
        client,
        api_prefix=api_prefix,
        headers=identity.owner_headers(),
        project_id=str(identity.project_b_id),
    )

    assert page == {"items": [], "next_cursor": None}


def test_repeated_create_requests_are_explicitly_distinct_meetings(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
) -> None:
    first = _create_meeting(
        client,
        api_prefix=api_prefix,
        identity=identity,
        project_id=identity.project_a_id,
        started_at="2026-08-08T09:00:00+08:00",
    )
    second = _create_meeting(
        client,
        api_prefix=api_prefix,
        identity=identity,
        project_id=identity.project_a_id,
        started_at="2026-08-08T09:00:00+08:00",
    )

    assert second["id"] != first["id"]
    page = _list(
        client,
        api_prefix=api_prefix,
        headers=identity.owner_headers(),
        project_id=str(identity.project_a_id),
    )
    assert {first["id"], second["id"]} <= {item["id"] for item in page["items"]}


def test_meeting_status_archive_and_repeated_archive_are_consistent(
    client: httpx.Client,
    app: FastAPI,
    api_prefix: str,
    identity: Identity,
) -> None:
    meeting = _create_meeting(
        client,
        api_prefix=api_prefix,
        identity=identity,
        project_id=identity.project_a_id,
        started_at="2026-08-09T09:00:00+08:00",
        ended=True,
    )

    async def mark_compiled() -> None:
        async with app.state.database.transaction() as session:
            await session.execute(
                sa.update(Meeting)
                .where(Meeting.id == UUID(meeting["id"]))
                .values(ingest_status=IngestStatus.COMPILED)
            )

    asyncio.run(mark_compiled())
    status = assert_success(
        client.get(
            f"{api_prefix}/meetings/{meeting['id']}/status",
            headers=identity.owner_headers(),
        )
    )
    assert status["capture_state"] == "sealed"
    assert status["ingest_status"] == "compiled"
    assert status["display_status"] == "compiled"

    first = assert_success(
        client.post(
            f"{api_prefix}/meetings/{meeting['id']}/archive",
            headers=identity.owner_headers(),
        )
    )
    replay = assert_success(
        client.post(
            f"{api_prefix}/meetings/{meeting['id']}/archive",
            headers=identity.owner_headers(),
        )
    )
    assert first["ingest_status"] == "archived"
    assert replay["id"] == first["id"]
    assert replay["ingest_status"] == "archived"


def test_cross_project_and_over_classification_meetings_are_hidden_by_id(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
) -> None:
    cross_project = _create_meeting(
        client,
        api_prefix=api_prefix,
        identity=identity,
        project_id=identity.project_b_id,
        started_at="2026-08-10T09:00:00+08:00",
    )
    l3 = _create_meeting(
        client,
        api_prefix=api_prefix,
        identity=identity,
        project_id=identity.project_a_id,
        started_at="2026-08-10T10:00:00+08:00",
        classification="L3",
    )

    hidden_project = client.get(
        f"{api_prefix}/meetings/{cross_project['id']}",
        headers=identity.project_member_headers(identity.project_a_id),
    )
    assert hidden_project.status_code == 404
    limited_headers = {**identity.owner_headers(), "X-Classification-Ceiling": "L2"}
    hidden_l3 = client.get(
        f"{api_prefix}/meetings/{l3['id']}",
        headers=limited_headers,
    )
    assert hidden_l3.status_code == 404
    discovery = _list(
        client,
        api_prefix=api_prefix,
        headers=limited_headers,
        project_id=str(identity.project_a_id),
    )
    assert l3["id"] not in {item["id"] for item in discovery["items"]}


def test_meeting_remains_readable_after_service_restart(settings, identity) -> None:
    first_app = create_app(settings=settings)
    with TestClient(first_app) as client:
        created = _create_meeting(
            client,
            api_prefix=settings.api_v1_prefix,
            identity=identity,
            project_id=identity.project_a_id,
            started_at="2026-08-11T09:00:00+08:00",
        )

    restarted_app = create_app(settings=settings)
    with TestClient(restarted_app) as client:
        fetched = assert_success(
            client.get(
                f"{settings.api_v1_prefix}/meetings/{created['id']}",
                headers=identity.owner_headers(),
            )
        )
        assert fetched["id"] == created["id"]
        assert fetched["project_id"] == str(identity.project_a_id)
