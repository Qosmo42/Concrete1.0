import asyncio
import json
import secrets
from contextlib import asynccontextmanager

import pytest
from pydantic import ValidationError
from websockets.asyncio.server import serve

from phone_agent.device.protocol import PortalRpcError, Posted, Removed
from phone_agent.device.ws_client import PortalClient


@asynccontextmanager
async def loopback(handler):
    token = secrets.token_urlsafe()
    headers = []

    async def accept(ws):
        headers.append(ws.request.headers["Authorization"])
        await handler(ws)

    async with asyncio.timeout(3), serve(accept, "127.0.0.1", 0) as server:
        port = server.sockets[0].getsockname()[1]
        async with PortalClient(token, port) as client:
            yield client
    assert headers == [f"Bearer {token}"]


async def test_out_of_order_responses_and_interleaved_events(notification):
    removed = {
        "key": notification["key"],
        "package_name": notification["package_name"],
        "timestamp_ms": notification["post_time_ms"] + 200,
    }
    requests = []

    async def handler(ws):
        requests.extend([json.loads(await ws.recv()), json.loads(await ws.recv())])
        responses = {
            "app.list": [{"package_name": "dev.phoneagent.portal", "label": "Portal"}],
            "notif.list": {"active": [notification], "recent": [notification]},
        }
        for req, event, params in zip(
            reversed(requests),
            ["event.notification_posted", "event.notification_removed"],
            [notification, removed],
            strict=True,
        ):
            await ws.send(
                json.dumps({"jsonrpc": "2.0", "method": event, "params": params})
            )
            await ws.send(
                json.dumps(
                    {
                        "jsonrpc": "2.0",
                        "id": req["id"],
                        "result": responses[req["method"]],
                    }
                )
            )

    async with loopback(handler) as client:
        apps, notifications = await asyncio.gather(
            client.call("app.list"), client.call("notif.list")
        )
        assert apps == [{"package_name": "dev.phoneagent.portal", "label": "Portal"}]
        assert notifications == {"active": [notification], "recent": [notification]}
        events = client.events()
        posted, dismissed = await anext(events), await anext(events)
        assert isinstance(posted, Posted)
        assert posted.params.model_dump() == notification
        assert isinstance(dismissed, Removed)
        assert dismissed.params.model_dump() == removed

    assert requests[0]["id"] != requests[1]["id"]
    for req in requests:
        assert set(req) == {"jsonrpc", "id", "method", "params"}
        assert req["jsonrpc"] == "2.0"
        assert req["params"] == {}


async def test_structured_rpc_error():
    error = {
        "code": -32010,
        "message": "SCREENSHOT_COOLDOWN",
        "data": {"retry_after_ms": 650},
    }

    async def handler(ws):
        req = json.loads(await ws.recv())
        await ws.send(json.dumps({"jsonrpc": "2.0", "id": req["id"], "error": error}))

    async with loopback(handler) as client:
        with pytest.raises(PortalRpcError) as info:
            await client.call("ui.observe", {"include_screenshot": True})
        assert info.value.code == -32010
        assert info.value.message == "SCREENSHOT_COOLDOWN"
        assert info.value.data == {"retry_after_ms": 650}


async def test_internal_error_completes_one_call_and_keeps_connection_open():
    async def handler(ws):
        launch = json.loads(await ws.recv())
        error = {"code": -32603, "message": "INTERNAL_ERROR"}
        await ws.send(
            json.dumps({"jsonrpc": "2.0", "id": launch["id"], "error": error})
        )
        apps = json.loads(await ws.recv())
        assert apps["method"] == "app.list"
        await ws.send(json.dumps({"jsonrpc": "2.0", "id": apps["id"], "result": []}))

    async with loopback(handler) as client:
        with pytest.raises(PortalRpcError) as info:
            await client.call("app.launch", {"package_name": "dev.example"})
        assert info.value.code == -32603
        assert info.value.message == "INTERNAL_ERROR"
        assert info.value.data is None
        assert await client.call("app.list") == []


async def test_timeout_no_retry_and_late_response():
    methods = []

    async def handler(ws):
        first, second = json.loads(await ws.recv()), json.loads(await ws.recv())
        methods.extend([first["method"], second["method"]])
        for request, result in [(first, {"ok": True}), (second, [])]:
            await ws.send(
                json.dumps(
                    {
                        "jsonrpc": "2.0",
                        "id": request["id"],
                        "result": result,
                    }
                )
            )

    async with loopback(handler) as client:
        with pytest.raises(TimeoutError):
            await client.call("action.tap", {"x": 1, "y": 7}, timeout_s=0.05)
        assert await client.call("app.list") == []
    assert methods == ["action.tap", "app.list"]


@pytest.mark.parametrize(
    ("bad_frame", "expected"),
    [
        (None, ConnectionError),
        ('{"jsonrpc":"2.0"}', ValidationError),
        (b"{}", ValueError),
    ],
)
async def test_connection_failure_wakes_both_consumers(bad_frame, expected):
    async def handler(ws):
        await ws.recv()
        if bad_frame is not None:
            await ws.send(bad_frame)

    async with loopback(handler) as client:
        results = await asyncio.gather(
            client.call("system.ping"),
            anext(client.events()),
            return_exceptions=True,
        )
        assert all(isinstance(result, expected) for result in results)
