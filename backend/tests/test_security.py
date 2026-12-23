"""Security validation: SSRF protection, masking, filenames and uploads."""

from __future__ import annotations

import socket

import pytest

from backend.core.errors import InvalidTargetError, UnsafeTargetError
from backend.core.security import (
    MASK,
    decode_upload,
    mask_auth,
    mask_body,
    mask_header_value,
    mask_headers,
    mask_query_items,
    mask_url,
    public_auth,
    sanitize_filename,
    validate_target_url,
)


# ---------------------------------------------------------------------------
# SSRF protection
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "url",
    [
        "http://127.0.0.1/admin",
        "http://127.1/",
        "http://localhost:8000/",
        "http://LOCALHOST./",
        "http://api.localhost/",
        "http://printer.local/",
        "http://metadata.google.internal/computeMetadata/v1/",
        "http://10.0.0.5/",
        "http://172.16.0.1/",
        "http://192.168.1.1/",
        "http://169.254.169.254/latest/meta-data/",
        "http://100.64.0.1/",
        "http://0.0.0.0/",
        "http://[::1]/",
        "http://[fd00::1]/",
        "http://[fe80::1]/",
        "http://[::ffff:127.0.0.1]/",
        "http://intranet/",
    ],
)
def test_private_and_local_targets_are_blocked_by_default(url):
    with pytest.raises(UnsafeTargetError):
        validate_target_url(url)


@pytest.mark.parametrize(
    "url",
    [
        "http://127.0.0.1:8000/x",
        "http://localhost:8000/x",
        "http://10.0.0.5/",
        "http://[::1]/",
    ],
)
def test_private_targets_allowed_after_explicit_permission(url):
    ips = validate_target_url(url, allow_private=True)
    assert ips


@pytest.mark.parametrize(
    "url,expected_code",
    [
        ("file:///etc/passwd", "blocked_target"),
        ("ftp://example.com/file", "blocked_target"),
        ("gopher://example.com/", "blocked_target"),
        ("javascript:alert(1)", "blocked_target"),
        ("", "invalid_target"),
        ("not a url", "invalid_target"),
        ("https://", "invalid_target"),
        ("https://user:pass@example.com/", "invalid_target"),
        ("http://example.com:99999/", "invalid_target"),
    ],
)
def test_invalid_urls_are_rejected(url, expected_code):
    with pytest.raises((InvalidTargetError, UnsafeTargetError)) as excinfo:
        validate_target_url(url)
    assert excinfo.value.code == expected_code


def test_public_ip_literal_is_allowed():
    ips = validate_target_url("https://93.184.216.34/path?x=1")
    assert ips == ["93.184.216.34"]


def test_hostname_resolving_to_private_ip_is_blocked(monkeypatch):
    def fake_getaddrinfo(host, port, *args, **kwargs):
        return [
            (socket.AF_INET, socket.SOCK_STREAM, 6, "", ("93.184.216.34", port)),
            (socket.AF_INET, socket.SOCK_STREAM, 6, "", ("10.1.2.3", port)),
        ]

    monkeypatch.setattr(socket, "getaddrinfo", fake_getaddrinfo)
    with pytest.raises(UnsafeTargetError) as excinfo:
        validate_target_url("https://rebind.example.com/data")
    assert "10.1.2.3" in excinfo.value.message
    assert validate_target_url("https://rebind.example.com/data", allow_private=True)


def test_unresolvable_host_raises_invalid_target(monkeypatch):
    def fail(*args, **kwargs):
        raise socket.gaierror("no such host")

    monkeypatch.setattr(socket, "getaddrinfo", fail)
    with pytest.raises(InvalidTargetError):
        validate_target_url("https://does-not-exist.example.com/")


# ---------------------------------------------------------------------------
# Secret masking
# ---------------------------------------------------------------------------


def test_mask_header_value_keeps_auth_scheme():
    assert mask_header_value("Authorization", "Bearer abc.def.ghi") == f"Bearer {MASK}"
    assert mask_header_value("authorization", "Basic dXNlcjpwYXNz") == f"Basic {MASK}"
    assert mask_header_value("X-Api-Key", "k-123") == MASK
    assert mask_header_value("X-Api-Key", "") == ""
    assert mask_header_value("Accept", "application/json") == "application/json"
    assert mask_header_value("X-Request-Id", "req_1") == "req_1"


def test_mask_headers_and_query_items():
    masked = mask_headers(
        [
            {"key": "Authorization", "value": "Bearer abc"},
            {"key": "Content-Type", "value": "application/json"},
            {"key": "Cookie", "value": "sid=1", "enabled": True},
        ]
    )
    assert masked[0] == {"key": "Authorization", "value": f"Bearer {MASK}", "masked": True}
    assert masked[1] == {"key": "Content-Type", "value": "application/json"}
    assert masked[2]["value"] == MASK and masked[2]["enabled"] is True

    query = mask_query_items([{"key": "api_key", "value": "secret"}, {"key": "page", "value": "2"}])
    assert query[0] == {"key": "api_key", "value": MASK, "masked": True}
    assert query[1] == {"key": "page", "value": "2"}


def test_mask_url_hides_credentials_and_secret_params():
    url = mask_url("https://user:pw@api.example.test/v1/x?api_key=first-secret&page=2&access_token=second-secret")
    for secret in ("user:pw", "first-secret", "second-secret"):
        assert secret not in url
    assert "page=2" in url
    assert url == "https://••••:••••@api.example.test/v1/x?api_key=••••••••&page=2&access_token=••••••••"


def test_mask_body_json_and_form():
    masked_json = mask_body('{"username": "ada", "password": "hunter2", "nested": {"refresh_token": "r", "ok": true}}')
    assert "hunter2" not in masked_json and "ada" in masked_json
    assert '"password": "••••••••"' in masked_json
    assert '"refresh_token": "••••••••"' in masked_json

    masked_form = mask_body("grant_type=client_credentials&client_secret=super-secret")
    assert "super-secret" not in masked_form
    assert "grant_type=client_credentials" in masked_form

    raw = "plain text body with no structure"
    assert mask_body(raw) == raw
    assert mask_body("") == ""


def test_mask_and_public_auth():
    masked = mask_auth({"type": "bearer", "token": "abc"})
    assert masked == {"type": "bearer", "token": "", "has_token": True}
    assert mask_auth({"type": "basic", "username": "ada", "password": "pw"}) == {
        "type": "basic",
        "username": "ada",
        "password": "",
        "has_password": True,
    }
    assert mask_auth({"type": "api_key", "api_key_name": "X-Key", "api_key_value": "v", "api_key_in": "query"}) == {
        "type": "api_key",
        "api_key_name": "X-Key",
        "api_key_value": "",
        "api_key_in": "query",
        "has_api_key": True,
    }
    assert mask_auth({"type": "none"}) == {"type": "none"}
    assert public_auth({"type": "bearer", "token": "abc"}) == {"type": "bearer", "token": ""}
    assert public_auth(None) == {"type": "none"}


# ---------------------------------------------------------------------------
# Uploads and filenames
# ---------------------------------------------------------------------------


def test_sanitize_filename_strips_paths_and_unsafe_characters():
    assert sanitize_filename("../../etc/passwd") == "passwd"
    assert sanitize_filename("C:\\Users\\me\\capture.har") == "capture.har"
    assert sanitize_filename("my file (1).json") == "my_file_1_.json"
    assert sanitize_filename("..") == "upload"
    assert sanitize_filename("") == "upload"
    assert sanitize_filename("***") == "upload"
    assert sanitize_filename("pasted.txt", default="pasted") == "pasted.txt"
    assert sanitize_filename(None) == "upload"
    assert sanitize_filename("a" * 300).__len__() <= 120


def test_decode_upload_validates_size_encoding_and_binary():
    assert decode_upload("\ufeffhello", filename="a.txt") == "hello"
    with pytest.raises(InvalidTargetError) as size_error:
        decode_upload("x" * 2048, filename="big.txt", max_bytes=1024)
    assert size_error.value.status_code == 413
    assert size_error.value.code == "file_too_large"
    with pytest.raises(InvalidTargetError) as binary_error:
        decode_upload(b"abc\x00def", filename="file.bin")
    assert binary_error.value.code == "unsupported_file"
    with pytest.raises(InvalidTargetError):
        decode_upload(b"\xff\xfe\xfa", filename="bad.txt")


def test_upload_validation_through_api(client):
    response = client.post("/api/imports", json={"kind": "auto", "filename": "notes.txt", "content": "just some notes"})
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "parse_error"

    response = client.post("/api/imports", json={"kind": "har", "filename": "evil.har", "content": "{}"})
    assert response.status_code == 422

    response = client.post("/api/imports", json={"kind": "curl", "filename": "x.txt", "content": "wget https://example.com"})
    assert response.status_code == 422
