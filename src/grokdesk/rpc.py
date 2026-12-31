"""Read-only Solana JSON-RPC client.

Only the methods in READ_METHODS can be called. Anything that signs, sends,
simulates or airdrops is refused before a request leaves the process.
"""

from __future__ import annotations

import itertools
import re
from typing import Any

import httpx

READ_METHODS = frozenset(
    {
        "getAccountInfo",
        "getBalance",
        "getHealth",
        "getMultipleAccounts",
        "getSignaturesForAddress",
        "getSlot",
        "getTokenLargestAccounts",
        "getTokenSupply",
        "getTransaction",
    }
)

_SECRET_QUERY = re.compile(r"([?&](?:api[-_]?key|token|key|auth)[^=]*=)[^&]+", re.IGNORECASE)


class ForbiddenMethod(PermissionError):
    """The RPC method is not on the read-only allowlist."""


class RpcError(RuntimeError):
    """The node returned an error or could not be reached."""


def redact_url(url: str) -> str:
    url = re.sub(r"//[^/@]+@", "//***@", url)
    return _SECRET_QUERY.sub(r"\1***", url)


class ReadOnlyRpc:
    def __init__(
        self,
        url: str,
        *,
        timeout: float = 10.0,
        transport: httpx.BaseTransport | None = None,
    ) -> None:
        self._url = url
        self._client = httpx.Client(timeout=timeout, transport=transport)
        self._ids = itertools.count(1)

    @property
    def display_url(self) -> str:
        return redact_url(self._url)

    def call(self, method: str, params: list[Any]) -> Any:
        if method not in READ_METHODS:
            raise ForbiddenMethod(f"{method} is not a read-only RPC method")
        payload = {"jsonrpc": "2.0", "id": next(self._ids), "method": method, "params": params}
        try:
            response = self._client.post(self._url, json=payload)
            response.raise_for_status()
            body = response.json()
        except (httpx.HTTPError, ValueError) as exc:
            raise RpcError(f"{method} failed at {self.display_url}: {type(exc).__name__}") from None
        if "error" in body:
            message = body["error"].get("message", "unknown error")
            raise RpcError(f"{method} returned an error: {message}")
        return body.get("result")

    def close(self) -> None:
        self._client.close()
