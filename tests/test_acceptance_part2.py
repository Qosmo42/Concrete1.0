import logging


def test_05_recall_roundtrip(offline):
    async def scenario(s):
        async with s.bridge() as bridge:
            s.push("private", serverId=None)
            s.push("group", threadId=s.room, senderId="bob")
            friend, group = await s.next_event(), await s.next_event()
            sent = await s.action("send_private_msg", user_id=friend["user_id"], message="bye")
            mid = sent["message_id"]
            assert type(mid) is int and mid > 0
            await s.action("delete_msg", message_id=mid)
            path, key, body = s.posts[-1]
            assert path == s.root + "messages/out-1/recall"
            assert path != s.root + f"messages/{mid}/recall"
            assert key and key.strip()
            assert body["serverId"] == "901"
            assert s.fake.recalls == [("out-1", "901")]

            assert not bridge.store.by_wx("private")["server_id"]
            s.fake.messages["private"]["serverId"] = "srv-private"
            start = len(s.paths)
            await s.action("delete_msg", message_id=friend["message_id"])
            path = s.root + "messages/private"
            assert s.paths[start:] == [path, path + "/recall"]
            assert s.fake.recalls[-1] == ("private", "srv-private")
            assert bridge.store.by_wx("private")["server_id"] == "srv-private"

            s.push("private", kind="message.recalled")
            s.push("group", kind="message.recalled", threadId=s.room,
                   senderId="bob", operatorId="alice")
            for original, kind in [(friend, "friend_recall"), (group, "group_recall")]:
                notice = await s.next_event()
                assert notice["post_type"] == "notice"
                assert notice["notice_type"] == kind
                assert notice["self_id"] == s.cfg.self_id
                assert notice["user_id"] == original["user_id"]
                assert notice["message_id"] == original["message_id"]
                if kind == "group_recall":
                    assert notice["group_id"] == group["group_id"]
                    assert notice["operator_id"] == friend["user_id"]
                else:
                    assert "group_id" not in notice
    offline(scenario)


def test_06_queries_and_restart_persistence(offline):
    async def scenario(s):
        async with s.bridge():
            s.push("private")
            s.push("old", threadId=s.room, senderId="bob")
            friend, old = await s.next_event(), await s.next_event()
            alice, bob = friend["user_id"], old["user_id"]
            gid, mid = old["group_id"], old["message_id"]

            login = await s.action("get_login_info")
            assert login["user_id"] == s.cfg.self_id and login["nickname"] == "Bot"
            contact, = await s.action("get_friend_list")
            assert contact["user_id"] == alice and contact["nickname"] == "Alice"
            assert contact["remark"] == "Friend"
            stranger = await s.action("get_stranger_info", user_id=alice)
            assert stranger["user_id"] == alice and stranger["nickname"] == "Alice"
            room, = await s.action("get_group_list")
            info = await s.action("get_group_info", group_id=gid)
            for group in (room, info):
                assert group["group_id"] == gid and group["group_name"] == "Team"
                assert group["member_count"] == 2 and group["max_member_count"] == 500
            member = await s.action("get_group_member_info", group_id=gid, user_id=bob)
            assert member["group_id"] == gid and member["user_id"] == bob
            assert member["nickname"] == "Bob" and member["card"] == "B"
            members = await s.action("get_group_member_list", group_id=gid)
            assert {m["user_id"]: m["role"] for m in members} == {alice: "owner", bob: "member"}
            msg = await s.action("get_msg", message_id=mid)
            assert msg["message_id"] == mid and msg["message"] == old["message"]
            assert msg["sender"]["user_id"] == bob
            version = await s.action("get_version_info")
            assert version["app_name"] == "NapCat.OneBot" and version["protocol_version"] == "v11"
            status = await s.action("get_status")
            assert status["online"] is True and status["good"] is True
            assert (await s.action("can_send_image"))["yes"] is True
            assert (await s.action("can_send_record"))["yes"] is False

        async with s.bridge():
            restored = await s.action("get_msg", message_id=mid)
            assert restored["message_id"] == mid and restored["message"] == old["message"]
            assert restored["sender"]["user_id"] == bob
            contact, = await s.action("get_friend_list")
            assert contact["user_id"] == alice
            s.push("old", threadId=s.room, senderId="bob")
            s.push("new", threadId=s.room, senderId="bob")
            new = await s.next_event()
            assert new["post_type"] == "message" and new["raw_message"] == "new"
            assert new["user_id"] == bob and new["group_id"] == gid
            assert new["message_id"] > mid
            assert s.events.empty()
    offline(scenario)


def test_07_fallback_actions_and_unknown_types(offline, caplog):
    async def scenario(s):
        async with s.bridge():
            s.push("group", threadId=s.room, senderId="bob")
            group = await s.next_event()
            gid, uid = group["group_id"], group["user_id"]
            target = dict(group_id=gid, user_id=uid)
            caplog.set_level(logging.WARNING)
            for action, params in [
                ("set_group_ban", dict(target, duration=60)),
                ("set_group_whole_ban", dict(group_id=gid, enable=True)),
                ("set_group_kick", target),
                ("set_group_admin", dict(target, enable=True)),
                ("set_group_card", dict(target, card="New")),
                ("send_like", dict(user_id=uid, times=1)),
            ]:
                caplog.clear()
                assert await s.action(action, **params) == {}
                assert any(r.levelno == logging.WARNING for r in caplog.records), action

            caplog.clear()
            ws = s.ws
            for kind in ("video_channel", "transfer", "pat"):
                s.push("unknown-" + kind, type=kind)
            s.push("normal")
            event = await s.next_event()
            assert event["post_type"] == "message" and event["raw_message"] == "normal"
            assert s.events.empty()
            assert s.ws is ws and not ws.closed
            assert not any(r.levelno >= logging.ERROR or r.exc_info for r in caplog.records)
    offline(scenario)


def test_08_reconnect_and_503_recovery(offline):
    async def scenario(s):
        async def check_connection():
            assert s.headers[-1] == str(s.cfg.self_id)
            lifecycle = await s.meta_event("lifecycle")
            assert lifecycle["sub_type"] == "connect"
            heartbeat = await s.meta_event("heartbeat")
            for event in (lifecycle, heartbeat):
                assert event["post_type"] == "meta_event"
                assert event["self_id"] == s.cfg.self_id

        async with s.bridge():
            await check_connection()
            cursor = "cursor-8"
            s.push("before", cursor=cursor)
            before = await s.next_event()
            assert before["raw_message"] == "before"
            path = s.root + "sends"
            s.fail(path, 2)
            sent = await s.action("send_private_msg", user_id=before["user_id"], message="retry")
            assert sent["message_id"] > before["message_id"]
            assert s.paths.count(path) == 3
            assert s.fake.sent == [dict(kind="text", threadId="alice", text="retry")]

            ws = s.ws
            await s.disconnect_ws()
            assert s.ws is not ws
            await check_connection()
            await s.disconnect_sse()
            query, last_id = s.streams[-1]
            assert query.get("after") == cursor or last_id == cursor
            s.push("before", cursor=cursor)
            s.push("after", cursor="cursor-9")
            after = await s.next_event()
            assert after["post_type"] == "message" and after["raw_message"] == "after"
            assert after["user_id"] == before["user_id"]
            assert after["message_id"] > sent["message_id"]
            assert s.events.empty()
    offline(scenario)
