"""One reader per connection, with independent RPC futures and a push stream."""

import asyncio
import logging
import socket
from collections.abc import AsyncIterator
from itertools import count
from time import monotonic
from typing import Self

from websockets.asyncio.client import ClientConnection, connect

from .protocol import (
    INCOMING,
    Event,
    Failure,
    Method,
    PortalRpcError,
    Request,
    Success,
)

log = logging.getLogger(__name__)


class PortalClient:
    def __init__(self, token: str, port: int = 18765):
        self._token = token
        self._port = port
        self._ids = count(1)
        self._ws: ClientConnection | None = None
        self._pending: dict[str, asyncio.Future[Success | Failure]] = {}
        self._events: asyncio.Queue[Event | Exception] = asyncio.Queue()

    async def connect(self) -> None:
        if self._ws is not None:
            raise RuntimeError("PortalClient is already connected")
        # A preconnected socket keeps the bearer token on loopback even when the
        # host has configured a system-wide WebSocket proxy.
        address = ("127.0.0.1", self._port)
        sock = socket.socket()
        sock.setblocking(False)
        try:
            async with asyncio.timeout(10):
                await asyncio.get_running_loop().sock_connect(sock, address)
                self._ws = await connect(
                    f"ws://127.0.0.1:{self._port}",
                    sock=sock,
                    additional_headers={"Authorization": f"Bearer {self._token}"},
                    max_size=16 * 1024 * 1024,
                )
        except BaseException:
            sock.close()
            raise
        self._events = asyncio.Queue()
        self._reader = asyncio.create_task(self._receive(self._ws))
        log.info("Portal connected", extra={"port": self._port})

    async def close(self) -> None:
        if self._ws is not None:
            await self._ws.close()
            await self._reader
            self._ws = None
            log.info("Portal disconnected")

    async def __aenter__(self) -> Self:
        await self.connect()
        return self

    async def __aexit__(self, *exc_info) -> None:
        await self.close()

    async def call(
        self,
        method: Method,
        params: dict[str, object] | None = None,
        *,
        timeout_s: float = 10,
    ) -> dict[str, object] | list[dict[str, object]]:
        if self._ws is None or self._reader.done():
            raise ConnectionError("Portal is not connected")
        request = Request(
            id=f"req-{next(self._ids)}",
            method=method,
            params={} if params is None else params,
        )
        future = asyncio.get_running_loop().create_future()
        self._pending[request.id] = future
        start = monotonic()
        try:
            async with asyncio.timeout(timeout_s):
                await self._ws.send(request.model_dump_json())
                response = await future
            if isinstance(response, Failure):
                raise PortalRpcError(response.error)
            return response.result
        finally:
            del self._pending[request.id]
            log.debug(
                "Portal RPC finished",
                extra={
                    "method": method,
                    "elapsed_ms": int(1000 * (monotonic() - start)),
                },
            )

    async def events(self) -> AsyncIterator[Event]:
        """Consume events in order. Disconnects also wake an idle subscriber."""
        while True:
            item = await self._events.get()
            if isinstance(item, Exception):
                raise item
            yield item

    async def _receive(self, ws: ClientConnection) -> None:
        failure: Exception = ConnectionError("Portal closed the connection")
        try:
            async for raw in ws:
                if not isinstance(raw, str):
                    raise ValueError("Portal requires UTF-8 JSON text frames")
                frame = INCOMING.validate_json(raw)
                if isinstance(frame, Event):
                    self._events.put_nowait(frame)
                elif frame.id is None:
                    raise PortalRpcError(frame.error)
                else:
                    future = self._pending.get(frame.id)
                    if future is None or future.done():
                        log.warning(
                            "Late or unknown RPC response", extra={"id": frame.id}
                        )
                    else:
                        future.set_result(frame)
        except Exception as exc:
            # Deliver the original transport or protocol failure to both consumers.
            failure = exc
            log.error("Portal reader failed", extra={"error": type(exc).__name__})
        finally:
            for future in self._pending.values():
                if not future.done():
                    future.set_exception(failure)
            self._events.put_nowait(failure)
