import asyncio
import base64
import json
from collections import Counter
from contextlib import asynccontextmanager, ExitStack
from unittest.mock import AsyncMock

import aiohttp
from aiohttp import web
import pytest

from wechat_onebot.backend import HttpWeChatBackend, WeChatBackend
from wechat_onebot.bridge import Bridge
from wechat_onebot.config import Config
from wechat_onebot.onebot_ws import ReverseWSClient
from wechat_onebot.store import Store

PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUB"
    "AScY42YAAAAASUVORK5CYII="
)
ROOM = "team@chatroom"
ACCOUNT = {"id": "account-bot", "ownUsername": "wxid_me", "nickname": "Bot"}
MEMBERS = [
    dict(userId="alice", nickname="Alice", card="A", isOwner=True),
    dict(username="bob", nickname="Bob", roomNickname="B", displayName="Bob"),
]


class FakeWeChatBackend(WeChatBackend):
    def __init__(self):
        self.messages = {}
        self.sent = []
        self.uploads = {}
        self.recalls = []
        self.queue = asyncio.Queue()

    async def accounts(self):
        return [ACCOUNT]

    async def contacts(self):
        return [dict(MEMBERS[0], remark="Friend")]

    async def groups(self):
        return [dict(groupId=ROOM, groupName="Team", memberCount=2, maxMemberCount=500)]

    async def members(self, room):
        assert room == ROOM
        return MEMBERS

    async def message(self, wx_id):
        return self.messages[wx_id]

    async def image(self, wx_id):
        assert wx_id in self.messages
        return PNG, "image/png"

    async def download(self, url):
        return PNG, "image/png"

    async def upload(self, path):
        return self.save(path.read_bytes())

    def save(self, blob):
        uid = f"upl_{len(self.uploads) + 1}"
        self.uploads[uid] = blob
        return uid

    async def send(self, body):
        self.sent.append(body)
        return dict(messageId=f"out-{len(self.sent)}", serverId=str(900 + len(self.sent)))

    async def recall(self, wx_id, server_id):
        self.recalls.append((wx_id, server_id))

    async def events(self):
        while (event := await self.queue.get()) is not None:
            yield event


@pytest.fixture
def memory(tmp_path):
    cfg = Config(account_id=ACCOUNT["id"], media_cache_dir=tmp_path)
    store = Store(":memory:", cfg.account_id, cfg.self_id)
    try:
        yield Bridge(cfg, FakeWeChatBackend(), store, AsyncMock(), ACCOUNT)
    finally:
        store.close()


async def bounded(awaitable):
    return await asyncio.wait_for(awaitable, 5)


class MockServer:
    room = ROOM
    png = PNG
    root = f"/v1/accounts/{ACCOUNT['id']}/"

    def __init__(self):
        self.fake = FakeWeChatBackend()
        self.failures = Counter()
        self.paths = []
        self.posts = []
        self.headers = []
        self.streams = []
        self.pending = {}
        self.events = asyncio.Queue()
        self.meta = asyncio.Queue()
        self.connected = asyncio.Event()
        self.streaming = asyncio.Event()
        self.serial = 0

    def fail(self, path, count):
        self.failures[path] = count

    @web.middleware
    async def record(self, request, handler):
        path = request.path
        self.paths.append(path)
        if request.method == "POST" and request.content_type == "application/json":
            self.posts.append((path, request.headers.get("Idempotency-Key"), await request.json()))
        if self.failures[path] > 0:
            self.failures[path] -= 1
            raise web.HTTPServiceUnavailable()
        return await handler(request)

    async def api(self, request):
        info = request.match_info
        if info.get("a", ACCOUNT["id"]) != ACCOUNT["id"]:
            raise web.HTTPNotFound()
        name = request.match_info.route.name
        if name in ("accounts", "groups", "contacts"):
            return web.json_response({"items": await getattr(self.fake, name)()})
        if name == "members":
            return web.json_response({"items": await self.fake.members(info["room"])})
        if name == "message":
            return web.json_response(await self.fake.message(info["id"]))
        if name in ("image", "download"):
            blob, mime = (await self.fake.image(info["id"]) if name == "image"
                          else await self.fake.download(request.path))
            return web.Response(body=blob, content_type=mime)
        if name == "uploads":
            if request.content_type != "multipart/form-data":
                raise web.HTTPBadRequest()
            reader = await request.multipart()
            field = await reader.next()
            if field is None or field.name != "file" or not field.filename:
                raise web.HTTPBadRequest()
            return web.json_response({"id": self.fake.save(bytes(await field.read()))})
        body = await request.json()
        if name == "sends":
            return web.json_response(await self.fake.send(body))
        await self.fake.recall(info["id"], body.get("serverId"))
        return web.json_response({})

    async def stream(self, request):
        response = web.StreamResponse(headers={"Content-Type": "text/event-stream"})
        await response.prepare(request)
        self.streams.append((dict(request.query), request.headers.get("Last-Event-ID")))
        queue = self.queue = asyncio.Queue()
        self.streaming.set()
        while (frame := await queue.get()) is not None:
            await response.write(frame)
        return response

    def push(self, mid, *, kind="message.committed", cursor=None, **fields):
        self.serial += 1
        data = dict(messageId=mid, serverId="srv-" + mid, senderId="alice",
                    threadId="alice", type="text", body=mid, direction="incoming")
        data.update(fields)
        if kind == "message.committed":
            self.fake.messages[mid] = data
        frame = f"id: {cursor or self.serial}\nevent: {kind}\ndata: {json.dumps(data)}\n\n"
        self.queue.put_nowait(frame.encode())

    async def disconnect_sse(self):
        self.streaming.clear()
        self.queue.put_nowait(None)
        await bounded(self.streaming.wait())

    async def socket(self, request):
        ws = web.WebSocketResponse()
        await ws.prepare(request)
        self.ws = ws
        self.headers.append(request.headers.get("X-Self-ID"))
        async for frame in ws:
            if frame.type != aiohttp.WSMsgType.TEXT:
                continue
            obj = frame.json()
            if "echo" in obj:
                self.pending[json.dumps(obj["echo"], sort_keys=True)].put_nowait(obj)
            elif obj.get("post_type") == "meta_event":
                self.meta.put_nowait((ws, obj))
                if obj["meta_event_type"] == "lifecycle":
                    self.connected.set()
            else:
                self.events.put_nowait(obj)
        return ws

    async def disconnect_ws(self):
        self.connected.clear()
        await bounded(self.ws.close())
        await bounded(self.connected.wait())

    async def meta_event(self, kind):
        async def find():
            while True:
                ws, event = await self.meta.get()
                if ws is self.ws and event["meta_event_type"] == kind:
                    return event
        return await bounded(find())

    async def next_event(self):
        return await bounded(self.events.get())

    async def call_action(self, action, params, echo):
        key = json.dumps(echo, sort_keys=True)
        assert key not in self.pending
        queue = self.pending[key] = asyncio.Queue()
        try:
            await bounded(self.ws.send_json(dict(action=action, params=params, echo=echo)))
            return await bounded(queue.get())
        finally:
            del self.pending[key]

    async def action(self, action, **params):
        self.serial += 1
        echo = {"seq": self.serial}
        result = await self.call_action(action, params, echo)
        assert result == dict(status="ok", retcode=0, data=result["data"], echo=echo)
        return result["data"]

    @asynccontextmanager
    async def bridge(self):
        cfg = self.cfg
        self.streaming.clear()
        self.connected.clear()
        async with aiohttp.ClientSession() as session:
            backend = HttpWeChatBackend(cfg, session)
            account, = await bounded(backend.accounts())
            with ExitStack() as stack:
                store = Store(cfg.db_path, cfg.account_id, cfg.self_id)
                stack.callback(store.close)
                bridge = Bridge(cfg, backend, store, ReverseWSClient(cfg, session), account)
                task = asyncio.create_task(bridge.run())
                try:
                    await bounded(self.connected.wait())
                    await bounded(self.streaming.wait())
                    yield bridge
                finally:
                    if hasattr(self, "queue"):
                        self.queue.put_nowait(None)
                    task.cancel()
                    result, = await bounded(asyncio.gather(task, return_exceptions=True))
                    if isinstance(result, BaseException) and not isinstance(result, asyncio.CancelledError):
                        raise result


@pytest.fixture
def offline(tmp_path):
    def run(test):
        async def scenario():
            server = MockServer()
            app = web.Application(middlewares=[server.record])
            prefix = "/v1/accounts/{a}/"
            for name, path in {
                "accounts": "/v1/accounts", "download": "/mock-img.png",
                "contacts": prefix + "contacts", "groups": prefix + "groups",
                "members": prefix + "groups/{room}/members",
                "message": prefix + "messages/{id}", "image": prefix + "messages/{id}/image",
            }.items():
                app.router.add_get(path, server.api, name=name)
            for name, path in (("uploads", "uploads"), ("sends", "sends"),
                               ("recall", "messages/{id}/recall")):
                app.router.add_post(prefix + path, server.api, name=name)
            app.router.add_get(prefix + "events/stream", server.stream)
            app.router.add_get("/ws", server.socket)
            runner = web.AppRunner(app, shutdown_timeout=1)
            await runner.setup()
            try:
                await web.TCPSite(runner, "127.0.0.1", 0).start()
                port = runner.addresses[0][1]
                server.base = f"http://127.0.0.1:{port}"
                server.cfg = Config(
                    api_base=server.base + "/v1", account_id=ACCOUNT["id"],
                    ws_url=f"ws://127.0.0.1:{port}/ws", db_path=tmp_path / "test.db",
                    media_cache_dir=tmp_path / "media", heartbeat_interval=0.05,
                    reconnect_initial=0.02, reconnect_max=0.1, request_timeout=2,
                )
                await asyncio.wait_for(test(server), 30)
            finally:
                await bounded(runner.cleanup())
        asyncio.run(scenario())
    return run
