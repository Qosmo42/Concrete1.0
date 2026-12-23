from fastapi import Response
import pytest

from app.browser_cookies import (
    ADMIN_SESSION_COOKIE,
    ADMIN_SESSION_MAX_AGE,
    OIDC_BINDING_COOKIE,
    OIDC_BINDING_MAX_AGE,
    clear_admin_session_cookie,
    clear_oidc_binding_cookie,
    set_admin_session_cookie,
    set_oidc_binding_cookie,
)


def test_admin_cookie_uses_host_prefix_and_secure_attributes():
    response = Response()
    set_admin_session_cookie(response, "opaque-session-secret")
    header = response.headers["set-cookie"].lower()
    assert header.startswith(f"{ADMIN_SESSION_COOKIE.lower()}=")
    assert "secure" in header
    assert "httponly" in header
    assert "samesite=lax" in header
    assert "path=/" in header
    assert "domain=" not in header
    assert f"max-age={ADMIN_SESSION_MAX_AGE}" in header


def test_oidc_binding_cookie_is_short_lived_and_host_only():
    response = Response()
    set_oidc_binding_cookie(response, "temporary-binding-secret")
    header = response.headers["set-cookie"].lower()
    assert header.startswith(f"{OIDC_BINDING_COOKIE.lower()}=")
    assert "secure" in header and "httponly" in header
    assert "samesite=lax" in header
    assert "domain=" not in header
    assert f"max-age={OIDC_BINDING_MAX_AGE}" in header


@pytest.mark.parametrize("setter", [set_admin_session_cookie, set_oidc_binding_cookie])
@pytest.mark.parametrize("value", ["", "x" * 513, None])
def test_cookie_setters_reject_invalid_values(setter, value):
    with pytest.raises(ValueError):
        setter(Response(), value)


def test_logout_cookie_clear_uses_matching_security_attributes():
    response = Response()
    clear_admin_session_cookie(response)
    clear_oidc_binding_cookie(response)
    headers = response.headers.getlist("set-cookie")
    assert len(headers) == 2
    for header in headers:
        lowered = header.lower()
        assert "max-age=0" in lowered
        assert "secure" in lowered and "httponly" in lowered
        assert "samesite=lax" in lowered
        assert "path=/" in lowered
        assert "domain=" not in lowered
