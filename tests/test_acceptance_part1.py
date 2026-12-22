import asyncio
import base64
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import url2pathname


def test_01_dedup_and_ranges(offline):
    async def scenario(s):
        async with s.bridge() as bridge:
            assert bridge.me == "wxid_me"
            s.push("first", cursor="same")
            s.push("first", cursor="same")
            s.push("mine", direction="outgoing")
            s.push("self", senderId="wxid_me")
            s.push("last", threadId=s.room, senderId="bob")
            first, last = await s.next_event(), await s.next_event()
            assert [first["raw_message"], last["raw_message"]] == ["first", "last"]
            assert s.events.empty()
            for event in (first, last):
                assert event["post_type"] == "message"
                assert event["self_id"] == s.cfg.self_id > 2999999999
                assert type(event["user_id"]) is int
                assert 1000000001 <= event["user_id"] <= 1999999999
                assert type(event["message_id"]) is int
                assert 0 < event["message_id"] < 1000000000
            assert first["user_id"] != last["user_id"]
            assert last["message_id"] == first["message_id"] + 1
            assert "group_id" not in first
            assert type(last["group_id"]) is int
            assert 2000000001 <= last["group_id"] <= 2999999999
    offline(scenario)


def test_02_native_quotes(offline):
    async def scenario(s):
        async with s.bridge():
            for action, wx, name, extra in [
                ("send_private_msg", "alice", "Alice", dict(sex="unknown", age=0)),
                ("send_group_msg", "alice", "Alice", dict(card="A", role="owner")),
                ("send_msg", "bob", "Bob", dict(card="B", role="member")),
            ]:
                group = "role" in extra
                room = s.room if group else wx
                ref = dict(messageId="ref-" + action, serverId="server-" + action)
                s.push(action, threadId=room, senderId=wx, quote=ref, body="[a]&b,c",
                       **({} if group else {"senderName": name}))
                event = await s.next_event()
                assert event["message_type"] == ("group" if group else "private")
                assert event["sender"] == dict(user_id=event["user_id"], nickname=name, **extra)
                reply, text = event["message"]
                assert reply["type"] == "reply"
                rid = reply["data"]["id"]
                assert int(rid) > 0
                assert text == dict(type="text", data={"text": "[a]&b,c"})
                assert event["raw_message"] == f"[CQ:reply,id={rid}]&#91;a&#93;&amp;b,c"
                target = {"group_id": event["group_id"]} if group else {"user_id": event["user_id"]}
                result = await s.action(action, message=[reply, text], **target)
                assert result["message_id"] > event["message_id"]
                path, key, body = s.posts[-1]
                assert path == s.root + "sends" and key and key.strip()
                assert body == dict(kind="text", threadId=room, text="[a]&b,c", quote=ref)
            assert len(s.posts) == 3
    offline(scenario)


def test_03_mentions_without_http(memory):
    async def scenario():
        room = "team@chatroom"
        backend = memory.backend
        backend.messages["m"] = dict(type="text", threadId=room, senderId="alice",
                                     mentions=dict(all=True, userIds=["bob"]), body="hi")
        await memory.handle_event(dict(kind="message.committed", messageId="m"))
        memory.ws.send.assert_awaited_once()
        event, = memory.ws.send.await_args.args
        everyone, member, text = event["message"]
        assert everyone == dict(type="at", data={"qq": "all"})
        uid = memory.store.entity("user", "bob")
        assert member == dict(type="at", data={"qq": str(uid)})
        assert memory.store.resolve("user", member["data"]["qq"]) == "bob"
        assert text == dict(type="text", data={"text": "hi"})
        missing = dict(type="at", data={"qq": "1999999999"})
        for parts, mentions, value in [
            ([member, member], {"userIds": ["bob"]}, "hi"),
            ([everyone], {"all": True}, "hi"),
            ([member, everyone], {"all": True}, "hi"),
            ([missing], None, "@1999999999hi"),
        ]:
            result = await memory.handle_action(
                "send_group_msg", dict(group_id=event["group_id"], message=parts + [text]))
            assert result["status"] == "ok"
            body = backend.sent[-1]
            assert body["threadId"] == room and body["text"] == value
            assert body.get("mentions") == mentions
    asyncio.run(asyncio.wait_for(scenario(), 5))


def test_04_images(offline, tmp_path):
    async def scenario(s):
        async with s.bridge():
            s.push("photo", type="image")
            event = await s.next_event()
            part, = event["message"]
            assert part["type"] == "image"
            uri = part["data"]["file"]
            assert uri.startswith("file:///") and part["data"]["url"] == uri
            cached = Path(url2pathname(urlsplit(uri).path))
            assert cached.parent == s.cfg.media_cache_dir.resolve()
            assert cached.read_bytes() == s.png
            assert s.root + "messages/photo/image" in s.paths
            local = tmp_path / "图 片.png"
            local.write_bytes(s.png)
            sources = ["base64://" + base64.b64encode(s.png).decode(), str(local),
                       local.as_uri(), s.base + "/mock-img.png"]
            for index, source in enumerate(sources, 1):
                start = len(s.paths)
                image = dict(type="image", data={"file": source})
                await s.action("send_private_msg", user_id=event["user_id"], message=[image])
                download = ["/mock-img.png"] if source.startswith("http:") else []
                assert s.paths[start:] == download + [s.root + "uploads", s.root + "sends"]
                uid = f"upl_{index}"
                assert s.fake.uploads[uid] == s.png
                assert s.fake.sent[-1] == dict(kind="image", sourceId=uid, threadId="alice")
            start = len(s.paths)
            parts = [dict(type="text", data={"text": "before"}), part,
                     dict(type="text", data={"text": "after"})]
            await s.action("send_msg", user_id=event["user_id"], message=parts)
            assert s.paths[start:] == [s.root + p for p in ("sends", "uploads", "sends", "sends")]
            assert s.fake.sent[-3:] == [
                dict(kind="text", threadId="alice", text="before"),
                dict(kind="image", threadId="alice", sourceId="upl_5"),
                dict(kind="text", threadId="alice", text="after"),
            ]
            assert s.fake.uploads["upl_5"] == s.png
    offline(scenario)
