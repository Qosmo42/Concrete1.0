import asyncio
from dataclasses import replace

from aiohttp import web

from tests.conftest import ACCOUNT, ROOM, bounded
from wechat_onebot.policy import AccessPolicy, decide_access
from wechat_onebot.runtime import BridgeRuntime
from wechat_onebot.web_ui import create_app


def test_17_access_policy_precedence():
    p_sandbox = AccessPolicy(
        filehelper_sandbox=True,
        group_mode="allow_all",
        private_mode="allow_all",
        group_whitelist=frozenset({ROOM}),
    )
    assert decide_access(p_sandbox, "filehelper") == (True, "filehelper_sandbox")
    assert decide_access(p_sandbox, ROOM) == (False, "sandbox_blocked")
    assert decide_access(p_sandbox, "alice") == (False, "sandbox_blocked")

    p_split = AccessPolicy(
        filehelper_sandbox=False,
        group_mode="whitelist",
        private_mode="whitelist",
        group_whitelist=frozenset({ROOM}),
        private_whitelist=frozenset({"alice", "filehelper"}),
        blacklist=frozenset({"alice"}),
    )
    assert decide_access(p_split, ROOM) == (True, "group_whitelist")
    assert decide_access(p_split, "other@chatroom") == (False, "not_in_group_whitelist")
    assert decide_access(p_split, "filehelper") == (True, "private_whitelist")
    # Blacklist beats whitelist
    assert decide_access(p_split, "alice") == (False, "blacklist")
    assert decide_access(p_split, "bob") == (False, "not_in_private_whitelist")


def test_18_web_gui_whitelist_hot_reload_and_auth(offline, tmp_path):
    async def scenario(s):
        runtime = BridgeRuntime(
            config_path=tmp_path / "config.json",
            base_config=replace(s.cfg, token="secret-tok-12345678"),
        )
        app = create_app(runtime, admin_token="adm-secret", auto_start=False)
        runner = web.AppRunner(app, shutdown_timeout=1)
        await runner.setup()
        try:
            await web.TCPSite(runner, "127.0.0.1", 0).start()
            port = runner.addresses[0][1]
            gui_base = f"http://127.0.0.1:{port}"

            import aiohttp
            async with aiohttp.ClientSession(cookie_jar=aiohttp.CookieJar(unsafe=True)) as client:
                # 1. HTML index accessible without token; API requires auth
                async with client.get(gui_base + "/") as r:
                    assert r.status == 200 and "WeChat-OneBot" in await r.text()
                async with client.get(gui_base + "/api/overview") as r:
                    assert r.status == 401

                # 2. Login via cookie
                async with client.post(gui_base + "/api/auth/login", json={"token": "adm-secret"}) as r:
                    assert r.status == 200

                # 3. Config masks secret and preserves token when submitted blank
                async with client.get(gui_base + "/api/config") as r:
                    cfg = await r.json()
                    assert cfg["has_token"] is True and "secret-tok-12345678" not in cfg["token_masked"]
                async with client.put(gui_base + "/api/config", json={
                    "api_base": s.base + "/v1", "ws_url": s.cfg.ws_url, "token": "",
                }) as r:
                    assert r.status == 200
                    assert runtime.cfg.token == "secret-tok-12345678"

                # 4. Start bridge via GUI API & run selftest
                async with client.post(gui_base + "/api/bridge/start") as r:
                    ov = await r.json()
                    assert ov["state"] == "running"
                await bounded(s.connected.wait())
                await bounded(s.streaming.wait())

                async with client.post(gui_base + "/api/selftest") as r:
                    st = await r.json()
                    assert st["all_ok"] is True and st["passed"] == st["total"]

                # 5. Fetch real-like group & private chats from Mock agent-wechat
                async with client.get(gui_base + "/api/chats?refresh=1") as r:
                    chats = await r.json()
                    assert any(g["id"] == ROOM for g in chats["groups"])
                    assert any(c["id"] == "filehelper" for c in chats["privates"])
                    assert any(c["id"] == "alice" for c in chats["privates"])

                # 6. Hot-update policy: disable sandbox, whitelist ONLY group ROOM (not alice)
                async with client.put(gui_base + "/api/policy", json={
                    "filehelper_sandbox": False,
                    "group_mode": "whitelist",
                    "private_mode": "whitelist",
                    "group_whitelist": [ROOM],
                    "private_whitelist": ["filehelper"],
                    "blacklist": [],
                }) as r:
                    assert r.status == 200

                # Push blocked private msg (alice) then allowed group msg (ROOM) without restarting bridge
                s.push("blocked_alice", threadId="alice", senderId="alice", body="should drop")
                s.push("allowed_grp", threadId=ROOM, senderId="alice", body="hello group")
                ev = await s.next_event()
                assert ev["message_type"] == "group" and ev["raw_message"] == "hello group"

                # 7. Group member info fallback when querying self_id (not in mock members)
                self_mem = await s.action("get_group_member_info",
                                          group_id=ev["group_id"], user_id=s.cfg.self_id)
                assert self_mem["user_id"] == s.cfg.self_id and self_mem["role"] == "member"

                # 8. Traces endpoint records inbound, blocked, and action traces
                async with client.get(gui_base + "/api/traces") as r:
                    traces = (await r.json())["items"]
                    dirs = {t["direction"] for t in traces}
                    assert {"inbound", "blocked", "action"}.issubset(dirs)

                # 9. Stop bridge via GUI API
                async with client.post(gui_base + "/api/bridge/stop") as r:
                    assert (await r.json())["state"] == "stopped"
        finally:
            await bounded(runner.cleanup())

    offline(scenario)
