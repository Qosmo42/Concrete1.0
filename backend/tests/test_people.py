from __future__ import annotations

import asyncio
import json
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID, uuid4

import httpx
import sqlalchemy as sa
from fastapi import FastAPI

from app.models.audit import AuditEvent
from app.models.enums import TaskStatus
from app.models.meeting import Meeting
from app.models.people import SpeakerIdentityBinding
from app.models.processing import ProcessingTask
from app.models.transcription import Transcript, TranscriptSegment
from tests.conftest import Identity
from tests.helpers import assert_error, assert_success
from tests.test_meeting_analysis import _upload_audio


def _create_person(
    client: httpx.Client,
    *,
    api_prefix: str,
    identity: Identity,
    name: str,
    organization: str = "Example Org",
    project_id: UUID | None = None,
    classification: str = "L2",
) -> dict[str, Any]:
    return assert_success(
        client.post(
            f"{api_prefix}/people",
            headers=identity.owner_headers(),
            json={
                "display_name": name,
                "organization": organization,
                "title": "Engineer",
                "notes": "Internal person note",
                "project_id": str(project_id or identity.project_a_id),
                "classification": classification,
            },
        ),
        201,
    )


def _create_meeting(
    client: httpx.Client,
    *,
    api_prefix: str,
    identity: Identity,
    project_id: UUID,
    classification: str,
    started_at: str = "2026-08-11T09:00:00+08:00",
) -> dict[str, Any]:
    ended_at = (datetime.fromisoformat(started_at) + timedelta(hours=1)).isoformat()
    return assert_success(
        client.post(
            f"{api_prefix}/meetings",
            headers=identity.owner_headers(),
            json={
                "project_id": str(project_id),
                "source_type": "meeting",
                "started_at": started_at,
                "ended_at": ended_at,
                "source_timezone": "Asia/Shanghai",
                "classification": classification,
                "capture_device_id": "people-test-recorder",
                "client_version": "1.0.0",
                "participants": [],
            },
        ),
        201,
    )


def _add_transcript(
    client: httpx.Client,
    app: FastAPI,
    *,
    api_prefix: str,
    identity: Identity,
    meeting_id: str,
    speakers: list[str | None],
) -> list[UUID]:
    upload = _upload_audio(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=meeting_id,
        key=f"people-transcript-{uuid4()}",
    )

    async def persist() -> list[UUID]:
        task_id = UUID(upload["transcription_task"]["id"])
        audio_id = UUID(upload["audio"]["id"])
        now = datetime.now(UTC)
        async with app.state.database.transaction() as session:
            task = await session.get(ProcessingTask, task_id)
            assert task is not None
            task.status = TaskStatus.SUCCEEDED
            task.attempt = 1
            task.attempt_count = 1
            task.started_at = now
            task.finished_at = now
            transcript = Transcript(
                vault_id=identity.vault_id,
                meeting_id=UUID(meeting_id),
                audio_id=audio_id,
                job_id=task_id,
                full_text="STRICT_TRANSCRIPT_SECRET must never enter identity audit metadata",
                provider="test",
            )
            session.add(transcript)
            await session.flush()
            segment_ids: list[UUID] = []
            for sequence, speaker in enumerate(speakers, start=1):
                segment_id = uuid4()
                segment_ids.append(segment_id)
                session.add(
                    TranscriptSegment(
                        id=segment_id,
                        transcript_id=transcript.id,
                        meeting_id=UUID(meeting_id),
                        audio_id=audio_id,
                        job_id=task_id,
                        sequence=sequence,
                        start_ms=(sequence - 1) * 1_000,
                        end_ms=sequence * 1_000,
                        speaker=speaker,
                        text=f"STRICT_TRANSCRIPT_SECRET segment {sequence}",
                        confidence=0.95,
                        provider="test",
                        provider_segment_id=f"people-segment-{sequence}",
                    )
                )
            return segment_ids

    return asyncio.run(persist())


def test_people_crud_filters_cursor_version_scope_and_l3_non_disclosure(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
) -> None:
    people = [
        _create_person(
            client,
            api_prefix=api_prefix,
            identity=identity,
            name=f"Cursor Person {index}",
            organization="Alpha Org" if index % 2 else "Beta Org",
        )
        for index in range(5)
    ]
    keyword = assert_success(
        client.get(
            f"{api_prefix}/people",
            headers=identity.owner_headers(),
            params={"keyword": "Person 3"},
        )
    )
    assert [item["id"] for item in keyword["items"]] == [people[3]["id"]]
    organization = assert_success(
        client.get(
            f"{api_prefix}/people",
            headers=identity.owner_headers(),
            params={"organization": "Alpha Org"},
        )
    )
    assert {item["id"] for item in organization["items"]} == {
        people[1]["id"],
        people[3]["id"],
    }

    collected: list[str] = []
    cursor = None
    while True:
        params: dict[str, Any] = {"limit": 2}
        if cursor is not None:
            params["cursor"] = cursor
        page = assert_success(
            client.get(
                f"{api_prefix}/people",
                headers=identity.owner_headers(),
                params=params,
            )
        )
        collected.extend(item["id"] for item in page["items"])
        cursor = page["next_cursor"]
        if cursor is None:
            break
    assert len(collected) == len(set(collected)) == 5
    assert set(collected) == {item["id"] for item in people}

    updated = assert_success(
        client.patch(
            f"{api_prefix}/people/{people[0]['id']}",
            headers=identity.owner_headers(),
            json={"expected_version": 1, "title": "Principal Engineer"},
        )
    )
    assert updated["row_version"] == 2
    assert_error(
        client.patch(
            f"{api_prefix}/people/{people[0]['id']}",
            headers=identity.owner_headers(),
            json={"expected_version": 1, "title": "Stale"},
        ),
        409,
        "VERSION_CONFLICT",
    )

    deleted = assert_success(
        client.delete(
            f"{api_prefix}/people/{people[1]['id']}",
            headers=identity.owner_headers(),
        )
    )
    assert deleted["deleted_at"] is not None
    active_ids = {
        item["id"]
        for item in assert_success(
            client.get(f"{api_prefix}/people", headers=identity.owner_headers())
        )["items"]
    }
    assert people[1]["id"] not in active_ids
    assert_success(
        client.get(
            f"{api_prefix}/people/{people[1]['id']}",
            headers=identity.owner_headers(),
        )
    )

    l3 = _create_person(
        client,
        api_prefix=api_prefix,
        identity=identity,
        name="Hidden L3 Person",
        classification="L3",
    )
    lower_headers = identity.owner_headers()
    lower_headers["X-Classification-Ceiling"] = "L2"
    lower_list_response = client.get(f"{api_prefix}/people", headers=lower_headers)
    lower_list = assert_success(lower_list_response)
    assert l3["id"] not in {item["id"] for item in lower_list["items"]}
    assert "Hidden L3 Person" not in lower_list_response.text
    assert_error(
        client.get(f"{api_prefix}/people/{l3['id']}", headers=lower_headers),
        404,
        "RESOURCE_NOT_FOUND",
    )
    member_list = assert_success(
        client.get(
            f"{api_prefix}/people",
            headers=identity.project_member_headers(identity.project_b_id),
        )
    )
    assert member_list["items"] == []


def test_speaker_aggregation_identity_lifecycle_appearances_and_safe_audit(
    client: httpx.Client,
    app: FastAPI,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
) -> None:
    meeting_id = str(sealed_meeting["id"])
    segment_ids = _add_transcript(
        client,
        app,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=meeting_id,
        speakers=["speaker_1", "speaker_2", "speaker_1", None],
    )
    person_a = _create_person(
        client,
        api_prefix=api_prefix,
        identity=identity,
        name="Person A",
    )
    person_b = _create_person(
        client,
        api_prefix=api_prefix,
        identity=identity,
        name="Person B",
    )

    speakers = assert_success(
        client.get(
            f"{api_prefix}/meetings/{meeting_id}/speakers",
            headers=identity.owner_headers(),
        )
    )
    assert speakers["speaker_data_status"] == "available"
    by_label = {item["speaker_label"]: item for item in speakers["items"]}
    assert by_label["speaker_1"] == {
        "speaker_label": "speaker_1",
        "person_id": None,
        "person_display_name": None,
        "identity_status": "unconfirmed",
        "segment_count": 3,
        "total_duration_ms": 3_000,
        "first_appeared_at_ms": 0,
        "last_appeared_at_ms": 4_000,
        "sample_segment_id": str(segment_ids[0]),
        "version": 1,
    }

    identity_url = f"{api_prefix}/meetings/{meeting_id}/speakers/speaker_1/identity"
    confirmed = assert_success(
        client.put(
            identity_url,
            headers=identity.owner_headers(),
            json={"person_id": person_a["id"], "expected_version": 1},
        )
    )
    assert confirmed["identity_status"] == "confirmed"
    assert confirmed["version"] == 1
    idempotent = assert_success(
        client.put(
            identity_url,
            headers=identity.owner_headers(),
            json={"person_id": person_a["id"], "expected_version": 999},
        )
    )
    assert idempotent["version"] == 1

    second_identity_url = (
        f"{api_prefix}/meetings/{meeting_id}/speakers/speaker_2/identity"
    )
    second_confirmed = assert_success(
        client.put(
            second_identity_url,
            headers=identity.owner_headers(),
            json={"person_id": person_b["id"], "expected_version": 1},
        )
    )
    assert second_confirmed["person_id"] == person_b["id"]
    both_bound = assert_success(
        client.get(
            f"{api_prefix}/meetings/{meeting_id}/speakers",
            headers=identity.owner_headers(),
        )
    )
    bound_by_label = {item["speaker_label"]: item for item in both_bound["items"]}
    assert bound_by_label["speaker_1"]["person_id"] == person_a["id"]
    assert bound_by_label["speaker_2"]["person_id"] == person_b["id"]
    assert_error(
        client.put(
            identity_url,
            headers=identity.owner_headers(),
            json={"person_id": person_b["id"], "expected_version": 999},
        ),
        409,
        "VERSION_CONFLICT",
    )
    rebound = assert_success(
        client.put(
            identity_url,
            headers=identity.owner_headers(),
            json={"person_id": person_b["id"], "expected_version": 1},
        )
    )
    assert rebound["person_id"] == person_b["id"]
    assert rebound["version"] == 2
    assert_error(
        client.request(
            "DELETE",
            identity_url,
            headers=identity.owner_headers(),
            json={"expected_version": 1},
        ),
        409,
        "VERSION_CONFLICT",
    )
    unbound = assert_success(
        client.request(
            "DELETE",
            identity_url,
            headers=identity.owner_headers(),
            json={"expected_version": 2},
        )
    )
    assert unbound["identity_status"] == "unconfirmed"
    assert unbound["version"] == 3
    reconfirmed = assert_success(
        client.put(
            identity_url,
            headers=identity.owner_headers(),
            json={"person_id": person_a["id"], "expected_version": 3},
        )
    )
    assert reconfirmed["version"] == 4

    detail = assert_success(
        client.get(
            f"{api_prefix}/people/{person_a['id']}",
            headers=identity.owner_headers(),
        )
    )
    assert detail["meeting_count"] == 1
    assert detail["segment_count"] == 3
    assert detail["recent_meetings"][0]["sample_segment_id"] == str(segment_ids[0])
    appearances = assert_success(
        client.get(
            f"{api_prefix}/people/{person_a['id']}/appearances",
            headers=identity.owner_headers(),
            params={"limit": 1},
        )
    )
    assert appearances["items"][0]["meeting_id"] == meeting_id
    assert appearances["items"][0]["speaker_label"] == "speaker_1"

    assert_success(
        client.delete(
            f"{api_prefix}/people/{person_a['id']}",
            headers=identity.owner_headers(),
        )
    )
    historical = assert_success(
        client.get(
            f"{api_prefix}/meetings/{meeting_id}/speakers",
            headers=identity.owner_headers(),
        )
    )
    historical_speaker = next(
        item for item in historical["items"] if item["speaker_label"] == "speaker_1"
    )
    assert historical_speaker["person_id"] == person_a["id"]
    assert_success(
        client.get(
            f"{api_prefix}/people/{person_a['id']}/appearances",
            headers=identity.owner_headers(),
        )
    )

    async def inspect_evidence() -> tuple[
        list[str | None],
        list[dict[str, Any]],
        dict[str, int],
    ]:
        async with app.state.database.session() as session:
            original_speakers = list(
                (
                    await session.scalars(
                        sa.select(TranscriptSegment.speaker)
                        .where(TranscriptSegment.meeting_id == UUID(meeting_id))
                        .order_by(TranscriptSegment.sequence)
                    )
                ).all()
            )
            events = list(
                (
                    await session.scalars(
                        sa.select(AuditEvent).where(
                            AuditEvent.event_type.like("speaker_identity.%")
                        )
                    )
                ).all()
            )
            binding_counts = dict(
                (
                    await session.execute(
                        sa.select(
                            SpeakerIdentityBinding.speaker_label,
                            sa.func.count(SpeakerIdentityBinding.id),
                        )
                        .where(SpeakerIdentityBinding.meeting_id == UUID(meeting_id))
                        .group_by(SpeakerIdentityBinding.speaker_label)
                    )
                ).all()
            )
            return (
                original_speakers,
                [event.event_metadata for event in events],
                binding_counts,
            )

    original_speakers, audit_metadata, binding_counts = asyncio.run(inspect_evidence())
    assert original_speakers == ["speaker_1", "speaker_2", "speaker_1", None]
    assert binding_counts == {"speaker_1": 1, "speaker_2": 1}
    assert len(audit_metadata) == 6
    assert all(
        set(metadata)
        == {"person_id", "meeting_id", "speaker_label", "operation", "version"}
        for metadata in audit_metadata
    )
    assert "STRICT_TRANSCRIPT_SECRET" not in json.dumps(audit_metadata)
    assert "Internal person note" not in json.dumps(audit_metadata)


def test_no_speaker_cross_project_binding_and_appearance_permission_filter(
    client: httpx.Client,
    app: FastAPI,
    api_prefix: str,
    identity: Identity,
) -> None:
    no_speaker_meeting = _create_meeting(
        client,
        api_prefix=api_prefix,
        identity=identity,
        project_id=identity.project_a_id,
        classification="L1",
    )
    _add_transcript(
        client,
        app,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=no_speaker_meeting["id"],
        speakers=[None],
    )
    unavailable = assert_success(
        client.get(
            f"{api_prefix}/meetings/{no_speaker_meeting['id']}/speakers",
            headers=identity.owner_headers(),
        )
    )
    assert unavailable["speaker_data_status"] == "available"
    assert unavailable["items"] == [
        {
            "speaker_label": "speaker_1",
            "person_id": None,
            "person_display_name": None,
            "identity_status": "unconfirmed",
            "segment_count": 1,
            "total_duration_ms": 1_000,
            "first_appeared_at_ms": 0,
            "last_appeared_at_ms": 1_000,
            "sample_segment_id": unavailable["items"][0]["sample_segment_id"],
            "version": 1,
        }
    ]
    anonymous_person = _create_person(
        client,
        api_prefix=api_prefix,
        identity=identity,
        name="Anonymous Provider Person",
        project_id=identity.project_a_id,
        classification="L1",
    )
    anonymous_confirmed = assert_success(
        client.put(
            f"{api_prefix}/meetings/{no_speaker_meeting['id']}/speakers/speaker_1/identity",
            headers=identity.owner_headers(),
            json={"person_id": anonymous_person["id"], "expected_version": 1},
        )
    )
    assert anonymous_confirmed["person_id"] == anonymous_person["id"]

    meeting_a = _create_meeting(
        client,
        api_prefix=api_prefix,
        identity=identity,
        project_id=identity.project_a_id,
        classification="L1",
        started_at="2026-08-11T11:00:00+08:00",
    )
    _add_transcript(
        client,
        app,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=meeting_a["id"],
        speakers=["speaker_1"],
    )
    person_a = _create_person(
        client,
        api_prefix=api_prefix,
        identity=identity,
        name="Project A Person",
        classification="L1",
    )
    person_b = _create_person(
        client,
        api_prefix=api_prefix,
        identity=identity,
        name="Project B Person",
        project_id=identity.project_b_id,
        classification="L1",
    )
    identity_url = (
        f"{api_prefix}/meetings/{meeting_a['id']}/speakers/speaker_1/identity"
    )
    assert_error(
        client.put(
            f"{api_prefix}/meetings/{meeting_a['id']}/speakers/Alice/identity",
            headers=identity.owner_headers(),
            json={"person_id": person_a["id"], "expected_version": 1},
        ),
        422,
        "INVALID_SPEAKER_LABEL",
    )
    assert_error(
        client.put(
            identity_url,
            headers=identity.owner_headers(),
            json={"person_id": person_b["id"], "expected_version": 1},
        ),
        403,
        "PERMISSION_DENIED",
    )
    assert_error(
        client.put(
            identity_url,
            headers=identity.worker_headers(),
            json={"person_id": person_a["id"], "expected_version": 1},
        ),
        403,
        "PERMISSION_DENIED",
    )
    assert_success(
        client.put(
            identity_url,
            headers=identity.project_member_headers(identity.project_a_id),
            json={"person_id": person_a["id"], "expected_version": 1},
        )
    )
    assert_error(
        client.get(
            f"{api_prefix}/meetings/{meeting_a['id']}/speakers",
            headers=identity.project_member_headers(identity.project_b_id),
        ),
        404,
        "RESOURCE_NOT_FOUND",
    )

    async def move_meeting_out_of_member_scope() -> None:
        async with app.state.database.transaction() as session:
            meeting = await session.get(Meeting, UUID(meeting_a["id"]))
            assert meeting is not None
            meeting.project_id = identity.project_b_id

    asyncio.run(move_meeting_out_of_member_scope())
    filtered = assert_success(
        client.get(
            f"{api_prefix}/people/{person_a['id']}/appearances",
            headers=identity.project_member_headers(identity.project_a_id),
        )
    )
    assert filtered["items"] == []
    filtered_detail = assert_success(
        client.get(
            f"{api_prefix}/people/{person_a['id']}",
            headers=identity.project_member_headers(identity.project_a_id),
        )
    )
    assert filtered_detail["meeting_count"] == 0
