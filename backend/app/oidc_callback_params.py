"""Strict, non-logging parser for OIDC authorization callback parameters.

This helper accepts already-parsed query pairs from a trusted HTTP framework.
It never trusts identity claims or provider-supplied error descriptions.
"""
from collections.abc import Sequence
from dataclasses import dataclass, field


@dataclass(frozen=True)
class OIDCCallbackParameters:
    state: str = field(repr=False)
    authorization_code: str = field(repr=False)


def _single(values: dict[str, list[str]], key: str) -> str | None:
    found = values.get(key)
    if found is None:
        return None
    if len(found) != 1:
        raise ValueError("OIDC callback contains duplicate security parameters.")
    return found[0]


def parse_oidc_callback_parameters(
    query_pairs: Sequence[tuple[str, str]],
    *,
    expected_issuer: str,
) -> OIDCCallbackParameters:
    """Extract one state and one code; reject errors, duplicates, and bad input."""
    if not isinstance(expected_issuer, str) or not expected_issuer:
        raise ValueError("Trusted OIDC issuer is required.")
    if not isinstance(query_pairs, Sequence) or isinstance(query_pairs, (str, bytes)):
        raise TypeError("OIDC callback query must be a sequence of key/value pairs.")
    values: dict[str, list[str]] = {}
    for pair in query_pairs:
        if (
            not isinstance(pair, tuple)
            or len(pair) != 2
            or not all(isinstance(item, str) for item in pair)
        ):
            raise ValueError("OIDC callback query contains malformed parameters.")
        key, value = pair
        if key in {"state", "code", "error", "iss"}:
            values.setdefault(key, []).append(value)

    if _single(values, "error") is not None:
        # Do not surface or log untrusted error_description text.
        raise ValueError("OIDC provider returned an authorization error.")
    response_issuer = _single(values, "iss")
    if response_issuer is not None and response_issuer != expected_issuer:
        raise ValueError("OIDC callback issuer does not match trusted configuration.")

    state = _single(values, "state")
    code = _single(values, "code")
    if (
        not isinstance(state, str)
        or not state
        or len(state) > 512
        or any(ord(char) < 0x21 or ord(char) > 0x7E for char in state)
    ):
        raise ValueError("OIDC callback state is missing or invalid.")
    if (
        not isinstance(code, str)
        or not code
        or len(code) > 4096
        or any(ord(char) < 0x21 or ord(char) > 0x7E for char in code)
    ):
        raise ValueError("OIDC callback authorization code is missing or invalid.")

    return OIDCCallbackParameters(state=state, authorization_code=code)
