import json
from contextlib import nullcontext
from dataclasses import FrozenInstanceError, replace

import pytest
from aiohttp.test_utils import TestClient, TestServer

from conftest import ACCOUNT, ROOM, bounded
from wechat_onebot import autostart, web_ui
from wechat_onebot.guard import GuardEvaluator, GuardRules
from wechat_onebot.runtime import BridgeRuntime


def test_guard_defaults_and_validation():
    rules = GuardRules.from_dict(None)
    assert rules == GuardRules.from_dict(json.loads(json.dumps(rules.to_dict())))
    assert rules.group_trigger_keywords == ("/ai", "助手")
    assert GuardEvaluator().evaluate(rules, thread_id=ROOM, is_group=True) == (True, "allowed")
    with pytest.raises(FrozenInstanceError):
        rules.rate_limit_per_min = 1
    for invalid in (
        {"quiet_start": "9:00"}, {"quiet_start": "24:00"}, {"quiet_end": "12:60"},
        {"group_trigger_mode": "invalid"}, {"group_trigger_keywords": [None]},
        {"rate_limit_per_min": -1}, {"rate_limit_per_min": 1001},
        {"rate_limit_per_min": True}, {"allow_quote_bot": "false"},
    ):
        with pytest.raises(ValueError):
            GuardRules.from_dict(invalid)


def test_quiet_hours_and_filehelper_precedence():
    guard = GuardEvaluator()
    rules = GuardRules(quiet_hours_enabled=True, group_trigger_mode="mention_only")
    for hhmm in (2300, 2359, 0, 759):
        assert guard.evaluate(rules, thread_id=ROOM, is_group=True,
                              local_hhmm=hhmm) == (False, "quiet_hours")
    for hhmm in (800, 2259):
        assert guard.evaluate(rules, thread_id="alice", is_group=False, local_hhmm=hhmm)[0]
    helper = dict(thread_id="filehelper", is_group=False, local_hhmm=0)
    assert guard.evaluate(rules, **helper) == (True, "filehelper_exempt")
    assert guard.evaluate(replace(rules, exempt_filehelper=False), **helper) == (False, "quiet_hours")

    daytime = replace(rules, quiet_start="08:00", quiet_end="12:00")
    assert not guard.evaluate(daytime, thread_id="alice", is_group=False, local_hhmm=800)[0]
    assert guard.evaluate(daytime, thread_id="alice", is_group=False, local_hhmm=1200)[0]
    assert guard.evaluate(replace(daytime, quiet_end="08:00"), thread_id="alice",
                          is_group=False, local_hhmm=800)[0]


def test_group_triggers():
    guard = GuardEvaluator()
    group = dict(thread_id=ROOM, is_group=True)
    mention = GuardRules(group_trigger_mode="mention_only")
    assert guard.evaluate(mention, **group) == (False, "trigger_mention_required")
    assert guard.evaluate(mention, **group, mentioned_self=True)[0]
    assert guard.evaluate(mention, **group, quoted_bot=True)[0]
    assert not guard.evaluate(replace(mention, allow_quote_bot=False), **group, quoted_bot=True)[0]
    assert guard.evaluate(mention, thread_id="alice", is_group=False)[0]

    keyword = GuardRules.from_dict({"group_trigger_mode": "keyword",
                                    "group_trigger_keywords": ["", "/ai", "助手"]})
    assert guard.evaluate(keyword, **group, text="hello", quoted_bot=True) == (False, "trigger_keyword_missed")
    assert guard.evaluate(keyword, **group, text="请 /AI 回答")[0]
    assert guard.evaluate(keyword, **group, text="小助手")[0]
    assert guard.evaluate(keyword, **group, mentioned_self=True)[0]


def test_sliding_window_counts_only_accepted_messages_per_thread():
    guard = GuardEvaluator()
    rules = GuardRules(rate_limit_per_min=2, group_trigger_mode="mention_only")

    def check(ts, room=ROOM):
        return guard.evaluate(rules, thread_id=room, is_group=True, mentioned_self=True, now_ts=ts)

    assert not guard.evaluate(rules, thread_id=ROOM, is_group=True, now_ts=0)[0]
    assert check(0)[0] and check(20)[0]
    assert check(30) == (False, "rate_limited")
    assert check(59) == (False, "rate_limited")
    assert check(59, "other@chatroom")[0]
    assert check(61)[0]  # Only the first accepted timestamp has expired.
    assert check(62) == (False, "rate_limited")
    assert check(81)[0]


@pytest.mark.asyncio
async def test_guard_persistence_snapshots_import_and_broadcast(tmp_path):
    path = tmp_path / "config.json"
    path.write_text('{"config": {}, "policy": {}}', encoding="utf-8")
    runtime = BridgeRuntime(path)
    assert runtime.guard_rules == GuardRules()
    queue = runtime.subscribe()
    saved = runtime.update_guard_rules({"group_trigger_mode": "keyword", "rate_limit_per_min": 3})
    assert runtime.traces[-1]["kind"] == "guard_rules"
    frames = [queue.get_nowait() for _ in range(queue.qsize())]
    assert {"type": "overview", "data": runtime.overview()} in frames
    runtime.unsubscribe(queue)
    assert BridgeRuntime(path).guard_rules.to_dict() == saved
    exported = runtime.export_config()
    assert exported["guard_rules"] == saved
    runtime.update_guard_rules({"quiet_hours_enabled": True})
    revision = runtime.list_snapshots()[0]["revision"]
    result = await runtime.rollback_snapshot(revision)
    assert result["overview"]["guard_rules"] == saved == BridgeRuntime(path).guard_rules.to_dict()
    await runtime.import_config({"guard_rules": {}})
    assert runtime.guard_rules == GuardRules()
    await runtime.import_config(exported)
    assert runtime.overview()["guard_rules"] == saved
    await runtime.import_config({"policy": runtime.policy.to_dict()})
    assert BridgeRuntime(path).guard_rules.to_dict() == saved


def test_guard_hot_update_after_access_policy(offline, tmp_path):
    async def scenario(server):
        runtime = BridgeRuntime(tmp_path / "config.json", base_config=server.cfg)
        runtime.update_policy({"group_whitelist": [ROOM]})
        try:
            assert (await runtime.start())["state"] == "running"
            await bounded(server.connected.wait())
            await bounded(server.streaming.wait())
            runtime.update_guard_rules({"group_trigger_mode": "mention_only"})
            server.push("denied", threadId="other@chatroom")
            server.push("miss", threadId=ROOM)
            server.push("mention", threadId=ROOM, mentions={"self": True})
            assert (await server.next_event())["raw_message"].endswith("mention")
            blocked = [t for t in runtime.traces if t["direction"] == "blocked"]
            assert [t["kind"] for t in blocked] == ["inbound", "guard"]
            assert blocked[1]["thread"] == ROOM
            assert blocked[1]["summary"] == "控流拦截 (trigger_mention_required)"

            server.push("quote", threadId=ROOM, quote={"senderId": ACCOUNT["ownUsername"]})
            assert (await server.next_event())["raw_message"] == "quote"
            runtime._store.remember("sent", ROOM, ACCOUNT["ownUsername"], server_id="123")
            server.push("reply", threadId=ROOM, quote={"serverId": "123"})
            assert (await server.next_event())["raw_message"].endswith("reply")
            runtime.update_guard_rules({"group_trigger_mode": "keyword"})
            server.push("ignored", threadId=ROOM, body="hello")
            server.push("match", threadId=ROOM, body="/AI help")
            assert (await server.next_event())["raw_message"] == "/AI help"
            assert runtime.stats["blocked"] == 3
        finally:
            await runtime.stop()

    offline(scenario)


class FakeRegistry:
    HKEY_CURRENT_USER = "HKCU"
    KEY_SET_VALUE = 2
    REG_SZ = 1

    def __init__(self):
        self.values = {}

    def OpenKey(self, hive, path, reserved=0, access=0):
        assert hive == self.HKEY_CURRENT_USER
        assert path == r"Software\Microsoft\Windows\CurrentVersion\Run"
        return nullcontext(self.values)

    CreateKeyEx = OpenKey

    def QueryValueEx(self, key, name):
        if name not in key:
            raise FileNotFoundError(name)
        return key[name], self.REG_SZ

    def SetValueEx(self, key, name, reserved, value_type, value):
        assert value_type == self.REG_SZ
        key[name] = value

    def DeleteValue(self, key, name):
        if name not in key:
            raise FileNotFoundError(name)
        del key[name]


def test_autostart_unsupported_and_launcher_selection(monkeypatch, tmp_path):
    monkeypatch.setattr(autostart, "winreg", None)
    root = tmp_path / "bridge with spaces"
    root.mkdir()
    status = autostart.set_autostart(True, root)
    assert not status["supported"] and not status["enabled"]
    assert "pythonw.exe" in status["expected_command"]
    assert f'"{root / "run_gui.py"}"' in status["expected_command"]
    tray = root / "run_tray.pyw"
    tray.touch()
    assert f'"{tray}"' in autostart.default_autostart_command(root)


@pytest.mark.asyncio
async def test_guard_and_autostart_api(monkeypatch, tmp_path):
    registry = FakeRegistry()
    monkeypatch.setattr(autostart, "winreg", registry)
    monkeypatch.setattr(web_ui, "ROOT_DIR", tmp_path)
    runtime = BridgeRuntime(tmp_path / "config.json")
    async with TestClient(TestServer(web_ui.create_app(runtime))) as client:
        rules_path = "/api/v1/guard/rules"
        assert await (await client.get(rules_path)).json() == GuardRules().to_dict()
        assert (await client.put(rules_path, json={"quiet_end": "24:00"})).status == 400
        assert runtime.list_snapshots() == []
        response = await client.put(rules_path, json={"rate_limit_per_min": 7})
        result = await response.json()
        assert result["ok"] and result["guard_rules"]["rate_limit_per_min"] == 7
        assert result["overview"]["guard_rules"] == await (await client.get(rules_path)).json()

        path = "/api/v1/system/autostart"
        before = await (await client.get(path)).json()
        assert before["supported"] and not before["enabled"]
        for invalid in ({}, {"enabled": "false"}, {"enabled": 1}):
            assert (await client.put(path, json=invalid)).status == 400
        assert not registry.values
        enabled = await (await client.put(path, json={"enabled": True})).json()
        assert enabled["enabled"] and enabled["command"] == before["expected_command"]
        assert registry.values == {"WeChatOneBotBridge": enabled["command"]}
        assert await (await client.get(path)).json() == enabled
        for _ in range(2):
            response = await client.put(path, json={"enabled": False})
            assert await response.json() == before
        assert not registry.values
