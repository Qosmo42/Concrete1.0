from datetime import datetime, timezone
from uuid import uuid4

import pytest
from pydantic import ValidationError

from app.event_schemas import DefensiveEventEnvelope


def valid_event() -> dict:
    return {
        "event_id": str(uuid4()),
        "event_family": "arp_identity_change",
        "asset_ref": "lab-router-01",
        "observed_at": datetime.now(timezone.utc).isoformat(),
        "sequence_number": 1,
        "change_observed": True,
        "trusted_baseline_available": True,
    }


def test_accepts_minimal_timezone_aware_event() -> None:
    event = DefensiveEventEnvelope.model_validate(valid_event())
    assert event.event_family == "arp_identity_change"


def test_rejects_unknown_fields_and_unbounded_payload_fields() -> None:
    data = valid_event()
    data["packet_payload"] = "must-not-be-accepted"
    with pytest.raises(ValidationError):
        DefensiveEventEnvelope.model_validate(data)


def test_rejects_naive_timestamp() -> None:
    data = valid_event()
    data["observed_at"] = "2026-12-20T10:00:00"
    with pytest.raises(ValidationError):
        DefensiveEventEnvelope.model_validate(data)


def test_rejects_unknown_event_family() -> None:
    data = valid_event()
    data["event_family"] = "arbitrary-command"
    with pytest.raises(ValidationError):
        DefensiveEventEnvelope.model_validate(data)


def test_rejects_invalid_asset_reference() -> None:
    data = valid_event()
    data["asset_ref"] = "../other-tenant"
    with pytest.raises(ValidationError):
        DefensiveEventEnvelope.model_validate(data)
