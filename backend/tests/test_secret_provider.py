from __future__ import annotations

import logging

import pytest
from pydantic import ValidationError

from app.core.config import Settings
from app.secrets.providers import (
    EnvironmentSecretProvider,
    SecretProviderError,
    WindowsProtectedSecretProvider,
    hydrate_runtime_secrets,
)
from app.secrets.providers import TestSecretProvider as InMemoryTestSecretProvider


def test_environment_and_test_secret_providers_never_return_plain_strings() -> None:
    environment = EnvironmentSecretProvider({"ASR_API_KEY": "temporary-fake-key"})
    test_provider = InMemoryTestSecretProvider({"MODEL_API_KEY": "temporary-model-key"})
    assert environment.get_secret("ASR_API_KEY").get_secret_value() == "temporary-fake-key"
    assert test_provider.get_secret("MODEL_API_KEY").get_secret_value() == "temporary-model-key"
    assert "temporary-fake-key" not in repr(environment.get_secret("ASR_API_KEY"))


def test_secret_hydration_is_fail_closed_and_logs_no_value(caplog) -> None:
    settings = Settings(
        _env_file=None,
        environment="test",
        database_url="sqlite+aiosqlite:///:memory:",
        vector_dimensions=8,
        asr_provider="vendor-http",
        asr_endpoint="https://asr.example.test",
        asr_api_key="placeholder",
    )
    settings.asr_api_key = None
    with caplog.at_level(logging.INFO), pytest.raises(SecretProviderError):
        hydrate_runtime_secrets(settings, InMemoryTestSecretProvider({}))
    assert "placeholder" not in caplog.text


def test_windows_secret_provider_rejects_missing_store_without_path_leak(tmp_path) -> None:
    provider = WindowsProtectedSecretProvider(tmp_path / "missing.json")
    with pytest.raises(SecretProviderError) as captured:
        provider.get_secret("MODEL_API_KEY")
    assert str(tmp_path) not in str(captured.value)


def test_formal_runtime_rejects_plaintext_secrets() -> None:
    with pytest.raises(ValidationError, match="plaintext environment secrets"):
        Settings(
            _env_file=None,
            environment="production",
            runtime_mode="usb_license",
            secret_provider="windows",
            usb_license_public_key_path="device.pub",
            app_manifest_public_key_path="release.pub",
            asr_api_key="must-not-be-in-formal-config",
        )

    with pytest.raises(ValidationError, match="plaintext environment secrets"):
        Settings(
            _env_file=None,
            environment="production",
            runtime_mode="usb_license",
            secret_provider="windows",
            usb_license_public_key_path="device.pub",
            app_manifest_public_key_path="release.pub",
            tts_api_key="must-not-be-in-formal-config",
        )


def test_disabled_integrations_do_not_require_a_secret_store(tmp_path) -> None:
    settings = Settings(
        _env_file=None,
        environment="test",
        database_url="sqlite+aiosqlite:///:memory:",
        vector_dimensions=8,
    )
    hydrate_runtime_secrets(
        settings,
        WindowsProtectedSecretProvider(tmp_path / "missing.json"),
    )


def test_one_mimo_secret_hydrates_text_asr_and_tts() -> None:
    settings = Settings(
        _env_file=None,
        environment="test",
        database_url="sqlite+aiosqlite:///:memory:",
        vector_dimensions=8,
        model_provider="xiaomi_mimo",
        model_base_url="https://api.xiaomimimo.com/v1",
        chat_model="mimo-v2.5-pro",
        asr_provider="xiaomi_mimo",
        asr_model="mimo-v2.5-asr",
        asr_endpoint="https://api.xiaomimimo.com/v1/chat/completions",
        asr_submit_mode="file",
        asr_synchronous=True,
        tts_provider="xiaomi_mimo",
        tts_endpoint="https://api.xiaomimimo.com/v1/chat/completions",
        tts_model="mimo-v2.5-tts",
    )

    hydrated = hydrate_runtime_secrets(
        settings,
        InMemoryTestSecretProvider({"MIMO_API_KEY": "one-mimo-secret"}),
    )

    assert hydrated.effective_model_api_key.get_secret_value() == "one-mimo-secret"
    assert hydrated.effective_tts_api_key.get_secret_value() == "one-mimo-secret"
    assert hydrated.asr_api_key is None
