from __future__ import annotations

import hashlib
import hmac
from datetime import UTC, datetime
from urllib.parse import urlencode
from uuid import UUID

from app.core.config import Settings


def _payload(audio_id: UUID, expires: int) -> bytes:
    return f"{audio_id}:{expires}".encode("ascii")


def create_signed_audio_url(
    settings: Settings,
    *,
    audio_id: UUID,
    now: datetime | None = None,
) -> str:
    if settings.asr_public_base_url is None or settings.asr_url_signing_secret is None:
        raise RuntimeError("signed audio URL settings are incomplete")
    current = now or datetime.now(UTC)
    expires = int(current.timestamp()) + settings.asr_signed_url_ttl_seconds
    signature = hmac.new(
        settings.asr_url_signing_secret.get_secret_value().encode("utf-8"),
        _payload(audio_id, expires),
        hashlib.sha256,
    ).hexdigest()
    query = urlencode({"expires": expires, "signature": signature})
    return (
        f"{settings.asr_public_base_url.rstrip('/')}"
        f"{settings.api_v1_prefix}/asr/audio/{audio_id}?{query}"
    )


def verify_signed_audio_url(
    settings: Settings,
    *,
    audio_id: UUID,
    expires: int,
    signature: str,
    now: datetime | None = None,
) -> bool:
    if settings.asr_url_signing_secret is None:
        return False
    current = now or datetime.now(UTC)
    current_timestamp = int(current.timestamp())
    if expires < current_timestamp:
        return False
    if expires > current_timestamp + settings.asr_signed_url_ttl_seconds + 60:
        return False
    expected = hmac.new(
        settings.asr_url_signing_secret.get_secret_value().encode("utf-8"),
        _payload(audio_id, expires),
        hashlib.sha256,
    ).hexdigest()
    return hmac.compare_digest(expected, signature)
