import base64
import json
from dataclasses import replace
from unittest.mock import AsyncMock, patch

import aiohttp
from aiohttp import web

from conftest import ACCOUNT, PNG, bounded
from wechat_onebot.backend import HttpWeChatBackend


def _offline(test):
    # The offline fixture owns the event loop and the HTTP, SSE and WS endpoints.
    def run(offline):
        offline(test)
    run.__name__ = test.__name__
    return run


def _image(blob, **fields):
    return dict(type="image", data=dict(file="base64://" + base64.b64encode(blob).decode(), **fields))


@_offline
async def test_09_allowed_threads_and_filehelper_self_loop_guard(s):
    s.cfg = replace(s.cfg, allowed_threads="filehelper", allow_filehelper_self=True)
    own = dict(threadId="filehelper", senderId=ACCOUNT["ownUsername"], direction="outgoing")
    async with s.bridge() as bridge:
        alice = bridge.store.entity("user", "alice")
        denied = await s.call_action("send_private_msg", dict(user_id=alice, message="no"), "deny")
        assert denied["status"] == "failed" and not s.fake.sent

        s.push("blocked")
        s.push("manual", body="hello", **own)
        event = await s.next_event()
        uid = bridge.store.entity("user", "filehelper")
        assert event["user_id"] == uid != event["self_id"]
        assert event["message_seq"] == event["message_id"]
        assert event["raw_message"] == "hello"

        await s.action("send_private_msg", user_id=uid, message="repeat")
        await s.action("send_private_msg", user_id=uid, message=[_image(PNG)])
        assert len(s.fake.sent) == 2
        # Distinct IDs exercise the content guard. Ordered events replace negative timeouts.
        s.push("text-echo", body="repeat", **own)
        s.push("image-echo", type=3, body="[图片]", **own)
        s.push("repeat-manual", body="repeat", **own)
        s.push("end", body="done", **own)
        assert [(await s.next_event())["raw_message"] for _ in range(2)] == ["repeat", "done"]


@_offline
async def test_10_real_quote_type49_and_server_id_fallback(s):
    async with s.bridge():
        s.push("quoted", type=49, appMessageType=57, body="new",
               quote=dict(serverId="123456789", embeddedText="old"))
        event = await s.next_event()
        reply, text = event["message"]
        assert reply["type"] == "reply" and text["data"]["text"] == "new"
        ref = int(reply["data"]["id"])
        history = await s.action("get_msg", message_id=ref)
        assert history["message_id"] == ref and history["message"][0]["data"]["text"] == "old"
        assert not any("/messages/srv:" in path for path in s.paths)
        await s.action("send_private_msg", user_id=event["user_id"],
                       message=[reply, dict(type="text", data=dict(text="again"))])
        assert s.fake.sent[-1]["quote"] == {"serverId": "123456789"}


def test_11_meme_sticker_magic_and_forward_and_emoji_like(offline, caplog):
    async def scenario(s):
        gif = base64.b64decode("R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==")
        parts = []
        read = aiohttp.BodyPartReader.read

        async def capture(part, *args, **kwargs):
            parts.append((part.filename, part.headers["Content-Type"]))
            return await read(part, *args, **kwargs)

        async with s.bridge():
            s.push("source")
            event = await s.next_event()
            uid = event["user_id"]
            with patch.object(aiohttp.BodyPartReader, "read", capture):
                await s.action("send_private_msg", user_id=uid,
                               message=[_image(gif, summary="[动画表情]", sub_type=1)])
            (filename, mime), = parts
            assert filename.endswith(".gif") and mime == "image/gif"
            assert list(s.fake.uploads.values()) == [gif]

            nodes = [dict(type="node", data=dict(name="Alice", uin=str(uid), content=[
                dict(type="text", data=dict(text=t))])) for t in ("first", "second")]
            await s.action("send_private_forward_msg", user_id=uid, messages=nodes)
            forward_dump = json.dumps(s.fake.sent[1:])
            assert "first" in forward_dump and "second" in forward_dump
            with caplog.at_level("WARNING"):
                like = await s.action("set_msg_emoji_like", message_id=event["message_id"], emoji_id="66")
            assert like == {}
            assert any("set_msg_emoji_like" in rec.getMessage() for rec in caplog.records)

    offline(scenario)


@_offline
async def test_12_http_202_polling_and_media_fallback(s):
    paths = []

    async def handle(request):
        path = request.path.removeprefix(s.root)
        paths.append((request.method, path))
        if path == "sends":
            body = await request.json()
            key = "job_2" if body["type"] == "image" else "send_1"
            return web.json_response(dict(id=key, state="queued"), status=202)
        if path == "sends/send_1":
            mid = None if paths.count(("GET", path)) == 1 else "msg_projected"
            return web.json_response(dict(state="accepted", localMessageId=mid, serverId="777"))
        if path == "media-jobs/job_2":
            ids = [] if paths.count(("GET", path)) == 1 else ["msg_2"]
            return web.json_response(dict(state="succeeded" if ids else "accepted", result=dict(
                messageIds=ids, serverMessageId="102")))
        if path == "messages/msg_2/media":
            return web.json_response({"items": [
                {"state": "available", "variant": "standard", "contentUrl": base + "/content.png"}
            ]})
        if path == "/content.png":
            return web.Response(body=PNG, content_type="image/png")
        raise web.HTTPNotFound()

    app = web.Application()
    app.router.add_route("*", "/{path:.*}", handle)
    runner = web.AppRunner(app)
    await runner.setup()
    try:
        await web.TCPSite(runner, "127.0.0.1", 0).start()
        base = f"http://127.0.0.1:{runner.addresses[0][1]}"
        async with aiohttp.ClientSession() as session:
            backend = HttpWeChatBackend(replace(s.cfg, api_base=base + "/v1"), session)
            for kind, fields, task, mid, sid in (
                ("text", {"text": "hi"}, "send_1", "msg_projected", "777"),
                ("image", {"uploadId": "upl_1"}, "job_2", "msg_2", "102"),
            ):
                sent = await bounded(backend.send(dict(threadId="alice", type=kind, **fields)))
                assert sent == dict(id=task, messageId=mid, serverId=sid)
            assert await bounded(backend.image("msg_2")) == (PNG, "image/png")
        assert paths == [
            ("POST", "sends"), ("GET", "sends/send_1"), ("GET", "sends/send_1"),
            ("POST", "sends"), ("GET", "media-jobs/job_2"), ("GET", "media-jobs/job_2"),
            ("GET", "messages/msg_2/image"), ("GET", "messages/msg_2/media"),
            ("GET", "/content.png"),
        ]
    finally:
        await bounded(runner.cleanup())


@_offline
async def test_13_accepted_without_local_id_fallback_and_server_id_dedup(s):
    s.cfg = replace(s.cfg, allowed_threads="filehelper", allow_filehelper_self=True)
    async with s.bridge() as bridge:
        uid = bridge.store.entity("user", "filehelper")
        queued = dict(id="send_3", state="queued")
        accepted = dict(state="accepted", localMessageId=None, serverId="888")
        with patch.object(bridge.backend, "_request", side_effect=[queued] + [accepted] * 9) as request, \
                patch("wechat_onebot.backend.asyncio.sleep", new_callable=AsyncMock):
            sent = await bridge.send("send_private_msg", dict(user_id=uid, message="repeat"))
        assert request.await_count == 10  # POST, first accepted GET, eight extra GETs
        row = bridge.store.by_id(sent["message_id"])
        assert (row["wx_msg_id"], row["server_id"]) == ("srv:888", "888")

        data = dict(threadId="filehelper", senderId=ACCOUNT["ownUsername"], direction="outgoing",
                    type=1, body="repeat", serverId="888")
        with patch.object(bridge.ws, "send", new_callable=AsyncMock) as send:
            for mid in ("msg_late", "msg_replayed"):
                # The second local ID has no remaining content guard to catch it.
                await bridge.handle_event(dict(kind="message.committed", data=dict(data, messageId=mid)))
                assert not bridge._recent_sent
                assert bridge.store.by_wx(mid)["reported"]
            send.assert_not_awaited()
