from app.csrf import generate_csrf_token, is_trusted_origin, validate_csrf_token


def test_csrf_token_is_random_and_validates_exact_match():
    first = generate_csrf_token()
    second = generate_csrf_token()
    assert first != second
    assert len(first) >= 32
    assert validate_csrf_token(expected=first, presented=first)
    assert not validate_csrf_token(expected=first, presented=second)


def test_csrf_token_rejects_missing_empty_and_oversized_values():
    assert not validate_csrf_token(expected=None, presented="x")
    assert not validate_csrf_token(expected="x", presented=None)
    assert not validate_csrf_token(expected="", presented="")
    assert not validate_csrf_token(expected="a" * 257, presented="a" * 257)


def test_origin_requires_exact_https_origin():
    allowed = {"https://admin.example.test"}
    assert is_trusted_origin(origin="https://admin.example.test", allowed_origins=allowed)
    assert not is_trusted_origin(origin="https://admin.example.test.attacker.invalid", allowed_origins=allowed)
    assert not is_trusted_origin(origin="https://admin.example.test/path", allowed_origins=allowed)
    assert not is_trusted_origin(origin="http://admin.example.test", allowed_origins=allowed)


def test_origin_allows_explicit_local_http_development_only():
    allowed = {"http://localhost:3000"}
    assert is_trusted_origin(origin="http://localhost:3000", allowed_origins=allowed)
    assert not is_trusted_origin(origin="http://localhost:3001", allowed_origins=allowed)
    assert not is_trusted_origin(origin="http://example.test", allowed_origins={"http://example.test"})


def test_origin_rejects_malformed_and_non_origin_values():
    allowed = {"https://admin.example.test"}
    for value in (None, "", "null", "https://user@admin.example.test",
                  "https://admin.example.test?x=1", "https://admin.example.test#x"):
        assert not is_trusted_origin(origin=value, allowed_origins=allowed)
