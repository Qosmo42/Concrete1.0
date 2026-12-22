from __future__ import annotations

import base64
import ctypes
import json
import os
import sys
from collections.abc import Mapping
from ctypes import wintypes
from pathlib import Path
from typing import Protocol

from pydantic import SecretStr

from app.core.config import Settings


class SecretProviderError(RuntimeError):
    """Safe fail-closed secret retrieval error without a secret value."""


class SecretProvider(Protocol):
    def get_secret(self, name: str) -> SecretStr | None: ...


class EnvironmentSecretProvider:
    def __init__(self, environment: Mapping[str, str] | None = None) -> None:
        self._environment = environment if environment is not None else os.environ

    def get_secret(self, name: str) -> SecretStr | None:
        value = self._environment.get(name)
        return SecretStr(value) if value else None


class TestSecretProvider:
    def __init__(self, secrets: Mapping[str, str]) -> None:
        self._secrets = dict(secrets)

    def get_secret(self, name: str) -> SecretStr | None:
        value = self._secrets.get(name)
        return SecretStr(value) if value else None


class _DataBlob(ctypes.Structure):
    _fields_ = [("cbData", wintypes.DWORD), ("pbData", ctypes.POINTER(ctypes.c_char))]


def _dpapi_unprotect(ciphertext: bytes) -> bytes:
    if sys.platform != "win32":
        raise SecretProviderError("Windows protected secrets require Windows DPAPI.")
    source_buffer = ctypes.create_string_buffer(ciphertext)
    source = _DataBlob(len(ciphertext), ctypes.cast(source_buffer, ctypes.POINTER(ctypes.c_char)))
    output = _DataBlob()
    crypt32 = ctypes.windll.crypt32
    kernel32 = ctypes.windll.kernel32
    if not crypt32.CryptUnprotectData(
        ctypes.byref(source),
        None,
        None,
        None,
        None,
        0x1,
        ctypes.byref(output),
    ):
        raise SecretProviderError("Windows protected secret could not be decrypted.")
    try:
        return ctypes.string_at(output.pbData, output.cbData)
    finally:
        kernel32.LocalFree(output.pbData)


class WindowsProtectedSecretProvider:
    """Reads per-user DPAPI ciphertext stored on the computer, never on the USB."""

    def __init__(self, store_path: Path | None = None) -> None:
        if store_path is None:
            local_app_data = os.environ.get("LOCALAPPDATA")
            if not local_app_data:
                raise SecretProviderError("Windows protected secret store is unavailable.")
            store_path = Path(local_app_data) / "KnowledgeVault" / "secrets.json"
        self._store_path = store_path
        self._loaded: dict[str, str] | None = None

    def _load(self) -> dict[str, str]:
        if self._loaded is not None:
            return self._loaded
        try:
            raw = json.loads(self._store_path.read_text(encoding="utf-8"))
        except (OSError, UnicodeError, json.JSONDecodeError) as exc:
            raise SecretProviderError("Windows protected secret store could not be read.") from exc
        if not isinstance(raw, dict) or any(
            not isinstance(name, str) or not isinstance(value, str)
            for name, value in raw.items()
        ):
            raise SecretProviderError("Windows protected secret store is invalid.")
        self._loaded = raw
        return raw

    def get_secret(self, name: str) -> SecretStr | None:
        encoded = self._load().get(name)
        if encoded is None:
            return None
        try:
            protected = base64.b64decode(encoded, validate=True)
            plaintext = _dpapi_unprotect(protected).decode("utf-8")
        except (ValueError, UnicodeError) as exc:
            raise SecretProviderError("Windows protected secret is invalid.") from exc
        return SecretStr(plaintext) if plaintext else None


def build_secret_provider(settings: Settings) -> SecretProvider:
    if settings.secret_provider == "environment":
        if settings.environment not in {"development", "test"}:
            raise SecretProviderError("Environment secrets are forbidden in formal runtime.")
        return EnvironmentSecretProvider()
    if settings.secret_provider == "windows":
        return WindowsProtectedSecretProvider(settings.windows_secret_store_path)
    if settings.environment != "test":
        raise SecretProviderError("Test secret provider is forbidden outside tests.")
    return TestSecretProvider({})


def hydrate_runtime_secrets(
    settings: Settings,
    provider: SecretProvider | None = None,
) -> Settings:
    provider = provider or build_secret_provider(settings)
    mappings = {
        "asr_api_key": "ASR_API_KEY",
        "asr_api_secret": "ASR_API_SECRET",
        "asr_url_signing_secret": "ASR_URL_SIGNING_SECRET",
        "model_api_key": "MODEL_API_KEY",
        "mimo_api_key": "MIMO_API_KEY",
        "embedding_api_key": "EMBEDDING_API_KEY",
        "tts_api_key": "TTS_API_KEY",
    }
    requested_fields: set[str] = set()
    if settings.asr_provider != "disabled":
        if settings.asr_provider == "xiaomi_mimo":
            requested_fields.update({"mimo_api_key", "model_api_key"})
        else:
            requested_fields.update({"asr_api_key", "asr_api_secret"})
        if settings.asr_submit_mode == "url":
            requested_fields.add("asr_url_signing_secret")
    if settings.model_provider != "disabled":
        requested_fields.add("model_api_key")
        if settings.model_provider == "xiaomi_mimo":
            requested_fields.add("mimo_api_key")
        if settings.model_provider == "dashscope":
            requested_fields.add("asr_api_key")
    if settings.embedding_model is not None and settings.embedding_provider != "model":
        requested_fields.add("embedding_api_key")
        if settings.embedding_provider == "dashscope":
            requested_fields.add("asr_api_key")
    if settings.tts_provider != "disabled":
        if settings.tts_provider == "xiaomi_mimo":
            requested_fields.update({"mimo_api_key", "model_api_key"})
        else:
            requested_fields.add("tts_api_key")
    for field_name in requested_fields:
        secret_name = mappings[field_name]
        # A MiMo key is deliberately isolated from the historical ASR/TTS
        # variables. It may come from the parsed dedicated MIMO_API_KEY or a
        # protected provider, but never from an Alibaba credential variable.
        if field_name == "asr_api_key" and settings.asr_provider == "mimo_asr":
            setattr(
                settings,
                field_name,
                settings.mimo_api_key or provider.get_secret("MIMO_API_KEY"),
            )
        elif field_name == "tts_api_key" and settings.tts_provider == "mimo_tts":
            setattr(
                settings,
                field_name,
                settings.mimo_api_key or provider.get_secret("MIMO_API_KEY"),
            )
        elif getattr(settings, field_name) is None:
            setattr(settings, field_name, provider.get_secret(secret_name))
    if settings.asr_provider != "disabled":
        asr_key = (
            settings.effective_mimo_api_key
            if settings.asr_provider == "xiaomi_mimo"
            else settings.asr_api_key
        )
        if asr_key is None:
            raise SecretProviderError("Required ASR secret is not configured.")
    if settings.model_provider != "disabled" and settings.effective_model_api_key is None:
        raise SecretProviderError("Required model secret is not configured.")
    if settings.tts_provider != "disabled" and settings.effective_tts_api_key is None:
        raise SecretProviderError("Required TTS secret is not configured.")
    if (
        settings.embedding_model is not None
        and settings.effective_embedding_api_key is None
    ):
        raise SecretProviderError("Required embedding secret is not configured.")
    if settings.asr_submit_mode == "url" and settings.asr_provider != "disabled":
        if settings.asr_url_signing_secret is None:
            raise SecretProviderError("Required URL signing secret is not configured.")
    return settings
