import pytest

from app.oidc_callback_params import parse_oidc_callback_parameters


ISSUER = "https://identity.example.test/realm"


def test_extracts_single_state_and_authorization_code():
    parsed = parse_oidc_callback_parameters(
        [("code", "synthetic-code"), ("state", "synthetic-state")],
        expected_issuer=ISSUER,
    )
    assert parsed.state == "synthetic-state"
    assert parsed.authorization_code == "synthetic-code"
    assert "synthetic-state" not in repr(parsed)
    assert "synthetic-code" not in repr(parsed)


@pytest.mark.parametrize(
    "pairs",
    [
        [("state", "one"), ("state", "two"), ("code", "code")],
        [("state", "state"), ("code", "one"), ("code", "two")],
        [("state", "state"), ("error", "access_denied")],
        [("state", "state")],
        [("code", "code")],
        [("state", ""), ("code", "code")],
        [("state", "state"), ("code", "")],
        [("state", "state\n"), ("code", "code")],
    ],
)
def test_rejects_invalid_or_ambiguous_callback_parameters(pairs):
    with pytest.raises(ValueError):
        parse_oidc_callback_parameters(pairs, expected_issuer=ISSUER)


def test_does_not_expose_provider_error_description():
    with pytest.raises(ValueError, match="authorization error") as exc:
        parse_oidc_callback_parameters(
            [
                ("state", "synthetic-state"),
                ("error", "access_denied"),
                ("error_description", "private-provider-detail"),
            ],
            expected_issuer=ISSUER
        )
    assert "private-provider-detail" not in str(exc.value)


def test_rejects_malformed_query_pair():
    with pytest.raises(ValueError, match="malformed"):
        parse_oidc_callback_parameters([("state", "ok"), "not-a-pair"], expected_issuer=ISSUER)


def test_rejects_non_sequence_input():
    with pytest.raises(TypeError):
        parse_oidc_callback_parameters("state=abc", expected_issuer=ISSUER)



def test_rejects_mismatched_optional_response_issuer():
    with pytest.raises(ValueError, match="issuer"):
        parse_oidc_callback_parameters(
            [
                ("state", "synthetic-state"),
                ("code", "synthetic-code"),
                ("iss", "https://wrong.example.test"),
            ],
            expected_issuer=ISSUER,
        )
