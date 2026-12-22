import json
from pathlib import Path

from tests.conftest import PNG


def test_14_onebot_ecosystem_actions_and_schemas(offline, caplog):
    async def scenario(s):
        async with s.bridge():
            s.push("g1", threadId="team@chatroom", senderId="alice", body="hello from group")
            ev = await s.next_event()
            gid = ev["group_id"]
            uid = ev["user_id"]
            assert ev["message_format"] == "array"

            # Dual-key & schema checks
            stranger = await s.action("get_stranger_info", user_id=str(uid))
            assert stranger["nickname"] == stranger["nick"] and "qid" in stranger
            ginfo = await s.action("get_group_info", group_id=str(gid))
            assert ginfo["group_id"] == gid and "group_memo" in ginfo and "group_create_time" in ginfo

            # Minimum compliant structures (must not return bare {} where plugins expect keys/lists)
            remain = await s.action("get_group_at_all_remain", group_id=gid)
            assert "can_at_all" in remain and "remain_at_all_count_for_group" in remain
            assert await s.action("get_essence_msg_list", group_id=gid) == []
            assert await s.action("get_group_notice", group_id=gid) == []
            assert await s.action("_get_group_notice", group_id=gid) == []
            assert (await s.action("get_online_clients"))["clients"] == []
            assert "cookies" in await s.action("get_cookies")
            assert "token" in await s.action("get_csrf_token")
            creds = await s.action("get_credentials")
            assert "cookies" in creds and "csrf_token" in creds
            honor = await s.action("get_group_honor_info", group_id=gid, type="all")
            assert honor["group_id"] == gid and isinstance(honor["talkative_list"], list)
            files = await s.action("get_group_root_files", group_id=gid)
            assert files == {"files": [], "folders": []}
            fs = await s.action("get_group_file_system_info", group_id=gid)
            assert "file_count" in fs and "limit_count" in fs

            # Graceful QQ-only action fallbacks
            with caplog.at_level("WARNING"):
                for act, params in [
                    ("send_poke", {"user_id": uid, "group_id": gid}),
                    ("group_poke", {"user_id": uid, "group_id": gid}),
                    ("friend_poke", {"user_id": uid}),
                    ("set_input_status", {"user_id": uid, "event_type": 1}),
                    ("set_essence_msg", {"message_id": ev["message_id"]}),
                    ("delete_essence_msg", {"message_id": ev["message_id"]}),
                    ("set_group_add_request", {"flag": "f1", "sub_type": "add", "approve": True}),
                    ("_send_group_notice", {"group_id": gid, "content": "hi"}),
                    ("mark_group_msg_as_read", {"group_id": gid}),
                ]:
                    assert await s.action(act, **params) == {}
            assert len(caplog.records) >= 9

    offline(scenario)


def test_15_onebot_segments_degradation_and_native_file_share(offline, tmp_path):
    async def scenario(s):
        sample_file = tmp_path / "report.txt"
        sample_file.write_text("hello report", encoding="utf-8")

        async with s.bridge():
            s.push("m_alice_1", threadId="alice", senderId="alice", body="hi alice")
            ev = await s.next_event()
            uid = ev["user_id"]
            mid = ev["message_id"]

            # 1) Mixed plugin segments: face, markdown, json card, music, contact, dice, rps, record, video, poke
            card = json.dumps({
                "prompt": "[卡片]",
                "meta": {"news": {"title": "AstrBot 更新", "desc": "新版本发布", "jumpUrl": "https://astrbot.app"}},
            }, ensure_ascii=False)
            await s.action("send_msg", message_type="private", user_id=str(uid), message=[
                {"type": "face", "data": {"id": "14"}},
                {"type": "markdown", "data": {"content": " 标题"}},
                {"type": "json", "data": {"data": card}},
                {"type": "music", "data": {"title": "晴天", "singer": "周杰伦", "url": "https://music.example/1"}},
                {"type": "contact", "data": {"id": "12345"}},
                {"type": "dice", "data": {"result": "6"}},
                {"type": "rps", "data": {"result": "2"}},
                {"type": "record", "data": {"file": "a.amr"}},
                {"type": "video", "data": {"url": "https://vid.example/v.mp4"}},
                {"type": "poke", "data": {"qq": str(uid)}},
            ])
            sent_text = s.fake.sent[-1]["text"]
            for expected in ("[微笑]", "标题", "AstrBot 更新", "https://astrbot.app",
                             "[音乐] 晴天 - 周杰伦", "[名片: 12345]", "[掷骰子:6]",
                             "[猜拳:2]", "[语音]", "[视频] https://vid.example/v.mp4"):
                assert expected in sent_text

            # 2) Pure reply segment (no text) must not raise no supported content
            await s.action("send_private_msg", user_id=uid, message=[{"type": "reply", "data": {"id": str(mid)}}])
            assert s.fake.sent[-1]["quote"]["messageId"] == "m_alice_1"

            # 3) Native share link card
            await s.action("send_private_msg", user_id=uid, message=[
                {"type": "share", "data": {"url": "https://example.com", "title": "示例站点", "content": "简介"}}
            ])
            share_body = s.fake.sent[-1]
            assert share_body["kind"] == "share" and share_body["url"] == "https://example.com"
            assert share_body["title"] == "示例站点"

            # 4) Native file send via upload_private_file and file segment
            await s.action("upload_private_file", user_id=uid, file=str(sample_file), name="report.txt")
            file_body = s.fake.sent[-1]
            assert file_body["kind"] == "file" and file_body["sourceId"].startswith("upl_")

            # 5) Empty segment array returns failed status cleanly without crashing WS
            bad = await s.call_action("send_private_msg", {"user_id": uid, "message": []}, "empty-err")
            assert bad["status"] == "failed" and bad["retcode"] != 0 and bad["echo"] == "empty-err"

    offline(scenario)


def test_16_forward_history_and_media_queries(offline):
    async def scenario(s):
        async with s.bridge():
            s.push("m_h1", threadId="alice", senderId="alice", body="first msg")
            ev1 = await s.next_event()
            uid = ev1["user_id"]

            s.push("m_h2", threadId="alice", senderId="alice", type="image", body="")
            ev_img = await s.next_event()
            img_uri = ev_img["message"][0]["data"]["file"]

            # get_image & get_file resolve cached media
            img_info = await s.action("get_image", file=img_uri)
            assert Path(img_info["file"]).exists() and img_info["size"] == len(PNG)
            file_info = await s.action("get_file", file=Path(img_info["file"]).name)
            assert Path(file_info["file"]).exists() and file_info["file_size"] == len(PNG)

            # send_forward_msg -> get_forward_msg -> clean_cache
            nodes = [
                {"type": "node", "data": {"name": "Bot", "uin": "3800000001", "content": "第一段"}},
                {"type": "node", "data": {"name": "Bot", "uin": "3800000001", "content": "第二段"}},
            ]
            fwd = await s.action("send_forward_msg", message_type="private", user_id=uid, messages=nodes)
            assert "forward_id" in fwd and fwd["message_id"] > 0
            fetched = await s.action("get_forward_msg", id=fwd["forward_id"])
            assert len(fetched["messages"]) == 2
            await s.action("clean_cache")
            assert (await s.action("get_forward_msg", id=fwd["forward_id"])) == {"messages": []}

            # get_friend_msg_history fallback to local SQLite store
            hist = await s.action("get_friend_msg_history", user_id=uid, count=10)
            assert len(hist["messages"]) >= 2
            assert all("message_id" in m and "sender" in m and isinstance(m["message"], list)
                       for m in hist["messages"])

    offline(scenario)
