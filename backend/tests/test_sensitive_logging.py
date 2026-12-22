from __future__ import annotations

import logging
from urllib.parse import quote

import httpx

from app.core.security import (
    SensitiveDataFilter,
    redact_mapping,
    redact_sensitive,
    safe_provider_exception_message,
)


def test_signed_urls_are_redacted_case_insensitively_and_recursively() -> None:
    inner = (
        "https://oss.example/audio.wav?Signature=signature-value&"
        "OSSAccessKeyId=access-value&SecurityToken=security-value&Expires=12345&"
        "x-oss-credential=oss-private-material&X-Amz-Signature=amazon-signature"
    )
    outer = (
        "https://provider.example/submit?TOKEN=outer-token&"
        f"callback={quote(quote(inner, safe=''), safe='')}&safe=value"
    )
    redacted = redact_sensitive(outer)

    for secret in (
        "signature-value",
        "access-value",
        "security-value",
        "12345",
        "oss-private-material",
        "amazon-signature",
        "outer-token",
    ):
        assert secret not in redacted
    assert "provider.example" in redacted
    assert "oss.example" in redacted
    assert "safe=value" in redacted
    assert redacted.count("[REDACTED]") >= 7


def test_mapping_and_log_filter_never_emit_complete_headers_or_credentials() -> None:
    headers = {
        "Authorization": "Bearer reusable-token",
        "X-Oss-Security-Token": "temporary-token",
        "x-amz-credential": "temporary-credential",
        "Content-Type": "application/json",
        "nested": {"access_key": "access-secret", "safe": "visible"},
    }
    redacted = redact_mapping(headers)
    assert redacted["Authorization"] == "[REDACTED]"
    assert redacted["X-Oss-Security-Token"] == "[REDACTED]"
    assert redacted["x-amz-credential"] == "[REDACTED]"
    assert redacted["Content-Type"] == "application/json"
    assert redacted["nested"] == {"access_key": "[REDACTED]", "safe": "visible"}

    record = logging.LogRecord(
        "test",
        logging.INFO,
        __file__,
        1,
        "request headers=%s",
        (headers,),
        None,
    )
    assert SensitiveDataFilter().filter(record)
    rendered = record.getMessage()
    assert "reusable-token" not in rendered
    assert "temporary-token" not in rendered
    assert "temporary-credential" not in rendered
    assert "access-secret" not in rendered
    assert "application/json" not in rendered
    assert "visible" not in rendered
    assert "Content-Type" in rendered


def test_supplier_exceptions_are_replaced_with_fixed_messages() -> None:
    raw = "vendor failed url=https://example.invalid?a=secret-value"
    safe = safe_provider_exception_message(provider="dashscope", operation="upload")
    assert safe == "dashscope upload failed"
    assert raw not in safe


def test_fully_encoded_query_assignments_are_redacted() -> None:
    encoded = "https://oss.example/file?Signature%3Dencoded-secret%26Expires%3D9999"
    redacted = redact_sensitive(encoded)
    assert "encoded-secret" not in redacted
    assert "9999" not in redacted
    assert redacted.count("[REDACTED]") == 2


def test_exception_info_drops_raw_supplier_message() -> None:
    secret_url = "https://oss.example/file?Signature=raw-signature"
    try:
        raise RuntimeError(f"supplier rejected {secret_url}")
    except RuntimeError:
        import sys

        record = logging.LogRecord(
            "test",
            logging.ERROR,
            __file__,
            1,
            "supplier request failed",
            (),
            sys.exc_info(),
        )
    assert SensitiveDataFilter().filter(record)
    assert record.exc_info is None
    assert record.exc_text == "RuntimeError: [EXCEPTION_DETAILS_REDACTED]"
    assert "raw-signature" not in (record.exc_text or "")


def test_url_objects_from_http_clients_are_redacted() -> None:
    url = httpx.URL("https://oss.example/file?X-Amz-Signature=object-secret")
    record = logging.LogRecord(
        "httpx",
        logging.INFO,
        __file__,
        1,
        "HTTP request %s status=%d",
        (url, 200),
        None,
    )
    assert SensitiveDataFilter().filter(record)
    assert "object-secret" not in record.getMessage()
    assert "[REDACTED]" in record.getMessage()
    assert "status=200" in record.getMessage()


def test_http_response_objects_are_not_serialized_to_logs() -> None:
    response = httpx.Response(
        400,
        json={"error": "full-provider-response", "token": "response-secret"},
    )
    record = logging.LogRecord(
        "httpx",
        logging.ERROR,
        __file__,
        1,
        "provider response=%s",
        (response,),
        None,
    )
    assert SensitiveDataFilter().filter(record)
    rendered = record.getMessage()
    assert rendered == "provider response=[HTTP_RESPONSE_REDACTED]"
    assert "full-provider-response" not in rendered
    assert "response-secret" not in rendered


def test_mapping_used_as_the_log_message_hides_all_values() -> None:
    record = logging.LogRecord(
        "test",
        logging.INFO,
        __file__,
        1,
        {"Authorization": "Bearer map-secret", "safe": "full-header-value"},
        (),
        None,
    )
    assert SensitiveDataFilter().filter(record)
    rendered = record.getMessage()
    assert "map-secret" not in rendered
    assert "full-header-value" not in rendered
    assert "Authorization" in rendered
