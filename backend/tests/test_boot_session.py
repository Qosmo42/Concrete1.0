from __future__ import annotations

from datetime import UTC, datetime, timedelta

import pytest

from app.boot.sessions import BootSessionManager
from app.core.errors import AppError


def test_one_time_credential_exchange_and_replay_detection() -> None:
    manager = BootSessionManager(credential_ttl_seconds=30, session_ttl_seconds=300)
    credential = manager.issue("worker")
    session = manager.exchange(credential.token, "worker")

    assert manager.validate_session(session.token, component="worker") == "worker"
    with pytest.raises(AppError) as replay:
        manager.exchange(credential.token, "worker")
    assert replay.value.code == "BOOT_SESSION_REPLAYED"


def test_boot_credentials_expire_and_are_component_bound() -> None:
    manager = BootSessionManager(credential_ttl_seconds=10, session_ttl_seconds=300)
    issued_at = datetime(2026, 8, 12, tzinfo=UTC)
    credential = manager.issue("client", now=issued_at)

    with pytest.raises(AppError) as wrong_component:
        manager.exchange(credential.token, "worker", now=issued_at)
    assert wrong_component.value.code == "BOOT_SESSION_INVALID"

    with pytest.raises(AppError) as expired:
        manager.exchange(
            credential.token,
            "client",
            now=issued_at + timedelta(seconds=11),
        )
    assert expired.value.code == "BOOT_SESSION_EXPIRED"


def test_unknown_or_missing_boot_session_is_rejected() -> None:
    manager = BootSessionManager()
    for token, expected in ((None, "BOOT_SESSION_REQUIRED"), ("unknown", "BOOT_SESSION_INVALID")):
        with pytest.raises(AppError) as captured:
            manager.validate_session(token)
        assert captured.value.code == expected


def test_api_restart_invalidates_old_exchanged_session() -> None:
    original = BootSessionManager()
    credential = original.issue("client")
    session = original.exchange(credential.token, "client")
    restarted = BootSessionManager()
    with pytest.raises(AppError) as captured:
        restarted.validate_session(session.token)
    assert captured.value.code == "BOOT_SESSION_INVALID"


def test_boot_http_exchange_uses_one_time_credentials(client, api_prefix: str) -> None:
    issued = client.post(f"{api_prefix}/boot-sessions")
    assert issued.status_code == 200
    credential = issued.json()["data"]["client_credential"]
    exchange = client.post(
        f"{api_prefix}/boot-sessions/exchange",
        json={"component": "client", "credential": credential},
    )
    assert exchange.status_code == 200
    assert len(exchange.json()["data"]["session_token"]) >= 32

    replay = client.post(
        f"{api_prefix}/boot-sessions/exchange",
        json={"component": "client", "credential": credential},
    )
    assert replay.status_code == 401
    assert replay.json()["error"]["code"] == "BOOT_SESSION_REPLAYED"
