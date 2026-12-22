from __future__ import annotations

import asyncio
import os
import sys
from dataclasses import dataclass
from uuid import UUID, uuid4

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

if sys.platform == "win32":
    asyncio.set_event_loop_policy(
        asyncio.WindowsSelectorEventLoopPolicy()
    )

# Importing app.main constructs the production ASGI object. Keep that harmless in
# lightweight test environments where the optional PostgreSQL driver may be absent.
os.environ["DATABASE_URL"] = "sqlite+aiosqlite:///:memory:"
os.environ["ASR_PROVIDER"] = "disabled"

from app.core.config import Settings
from app.main import create_app


@dataclass(frozen=True, slots=True)
class Identity:
    vault_id: UUID
    owner_id: UUID
    worker_id: UUID
    member_id: UUID
    project_a_id: UUID
    project_b_id: UUID

    def owner_headers(self, *, request_id: str = "test-request-owner") -> dict[str, str]:
        return {
            "X-Vault-ID": str(self.vault_id),
            "X-Actor-ID": str(self.owner_id),
            "X-Actor-Role": "owner",
            "X-Classification-Ceiling": "L3",
            "X-Request-ID": request_id,
        }

    def worker_headers(
        self,
        *,
        worker_name: str = "worker-test-01",
        request_id: str = "test-request-worker",
    ) -> dict[str, str]:
        return {
            "X-Vault-ID": str(self.vault_id),
            "X-Actor-ID": str(self.worker_id),
            "X-Actor-Role": "worker",
            "X-Classification-Ceiling": "L3",
            "X-Worker-ID": worker_name,
            "X-Request-ID": request_id,
        }

    def project_member_headers(
        self,
        project_id: UUID,
        *,
        request_id: str = "test-request-member",
    ) -> dict[str, str]:
        return {
            "X-Vault-ID": str(self.vault_id),
            "X-Actor-ID": str(self.member_id),
            "X-Actor-Role": "project_member",
            "X-Project-ID": str(project_id),
            "X-Classification-Ceiling": "L3",
            "X-Request-ID": request_id,
        }


@pytest.fixture
def identity() -> Identity:
    return Identity(
        vault_id=uuid4(),
        owner_id=uuid4(),
        worker_id=uuid4(),
        member_id=uuid4(),
        project_a_id=uuid4(),
        project_b_id=uuid4(),
    )


@pytest.fixture
def settings(tmp_path) -> Settings:
    database_path = (tmp_path / "knowledge-vault-test.db").as_posix()
    return Settings(
        _env_file=None,
        app_name="Knowledge Vault Test Service",
        app_version="9.8.7",
        build_sha="test-build-sha",
        environment="test",
        api_v1_prefix="/api/v1",
        database_url=f"sqlite+aiosqlite:///{database_path}",
        auto_create_schema=True,
        audio_storage_root=tmp_path / "data" / "audio",
        voice_qa_state_root=tmp_path / "data" / "state",
        backup_storage_root=tmp_path / "data" / "backups",
        export_storage_root=tmp_path / "data" / "exports",
        audio_max_upload_bytes=1024,
        vector_dimensions=8,
        model_provider="disabled",
        dev_auth_require_session=False,
    )


@pytest.fixture
def app(settings: Settings) -> FastAPI:
    return create_app(settings=settings)


@pytest.fixture
def client(app: FastAPI) -> TestClient:
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def api_prefix(settings: Settings) -> str:
    return settings.api_v1_prefix


@pytest.fixture
def sealed_meeting(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
) -> dict[str, object]:
    response = client.post(
        f"{api_prefix}/meetings",
        headers=identity.owner_headers(),
        json={
            "project_id": str(identity.project_a_id),
            "source_type": "meeting",
            "started_at": "2026-07-29T09:00:00+08:00",
            "ended_at": "2026-07-29T10:00:00+08:00",
            "source_timezone": "Asia/Shanghai",
            "classification": "L2",
            "capture_device_id": "test-recorder-01",
            "client_version": "1.2.3",
            "participants": [],
        },
    )
    assert response.status_code == 201, response.text
    return response.json()["data"]
