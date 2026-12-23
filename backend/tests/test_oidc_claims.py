from datetime import datetime, timezone
import hashlib

import pytest

from app.oidc_claims import validate_verified_id_token_claims


NOW = datetime(2026, 12, 20, 12, 0, tzinfo=timezone.utc)
NONCE = "synthetic-one-time-nonce"


def valid_claims():
    return {
        "iss": "https://identity.example.test/realm",
        "sub": "synthetic-subject-001",
        "aud": "mitma-admin",
        "exp": NOW.timestamp() + 300,
        "iat": NOW.timestamp() - 30,
        "nonce": NONCE,
    }


def validate(claims):
    return validate_verified_id_token_claims(
        claims,
        expected_issuer="https://identity.example.test/realm",
        client_id="mitma-admin",
        expected_nonce_hash=hashlib.sha256(NONCE.encode()).digest(),
        now=NOW,
    )


def test_accepts_claims_after_trusted_library_verification():
    identity = validate(valid_claims())
    assert identity.issuer == "https://identity.example.test/realm"
    assert identity.subject == "synthetic-subject-001"
    assert identity.audience == ("mitma-admin",)


@pytest.mark.parametrize("change", [
    {"iss": "https://identity.example.test.attacker.invalid/realm"},
    {"sub": ""},
    {"aud": "another-client"},
    {"exp": NOW.timestamp() - 120},
    {"iat": NOW.timestamp() + 120},
    {"nonce": "different-nonce"},
    {"nbf": NOW.timestamp() + 120},
    {"azp": "another-client"},
])
def test_rejects_invalid_core_claims(change):
    claims = valid_claims()
    claims.update(change)
    with pytest.raises(ValueError):
        validate(claims)


def test_multiple_audiences_require_matching_authorized_party():
    claims = valid_claims()
    claims["aud"] = ["mitma-admin", "another-client"]
    with pytest.raises(ValueError):
        validate(claims)
    claims["azp"] = "mitma-admin"
    assert validate(claims).audience == ("mitma-admin", "another-client")


@pytest.mark.parametrize("bad_audience", [
    [], ["mitma-admin", "mitma-admin"], ["mitma-admin", ""], 7, None,
])
def test_rejects_malformed_audience(bad_audience):
    claims = valid_claims()
    claims["aud"] = bad_audience
    with pytest.raises(ValueError):
        validate(claims)


@pytest.mark.parametrize("claim", ["exp", "iat"])
def test_requires_finite_numeric_dates(claim):
    claims = valid_claims()
    claims[claim] = float("nan")
    with pytest.raises(ValueError):
        validate(claims)


def test_rejects_invalid_clock_skew_and_naive_current_time():
    claims = valid_claims()
    args = {
        "claims": claims,
        "expected_issuer": "https://identity.example.test/realm",
        "client_id": "mitma-admin",
        "expected_nonce_hash": hashlib.sha256(NONCE.encode()).digest(),
    }
    with pytest.raises(ValueError):
        validate_verified_id_token_claims(**args, now=NOW, clock_skew_seconds=301)
    with pytest.raises(ValueError):
        validate_verified_id_token_claims(
            **args, now=datetime(2026, 12, 20, 12, 0),
        )
