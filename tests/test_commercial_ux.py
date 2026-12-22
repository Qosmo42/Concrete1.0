import json
from dataclasses import replace
from unittest.mock import patch

from aiohttp.test_utils import TestClient, TestServer
from yarl import URL

from conftest import ACCOUNT, ROOM, bounded
from wechat_onebot import web_ui
from wechat_onebot.policy import decide_access
from wechat_onebot.runtime import BridgeRuntime


TOKEN = "agent-private-123456"
WS_TOKEN = "onebot-private-789012"


def offline_ui(test):
    def run(offline, tmp_path):
        async def scenario(server):
            cfg = replace(server.cfg, token=TOKEN, ws_token=WS_TOKEN)
            runtime = BridgeRuntime(tmp_path / "config.json", base_config=cfg)
            async with TestClient(TestServer(web_ui.create_app(runtime))) as client:
                await test(server, runtime, client)

        offline(scenario)

    run.__name__ = test.__name__
    return run


async def request(client, method, path, status=200, **kwargs):
    async with client.request(method, path, **kwargs) as response:
        assert response.status == status, await response.text()
        return await response.json()


async def start(server, client):
    result = await request(client, "POST", "/api/bridge/start")
    assert result["state"] == "running"
    await bounded(server.connected.wait())
    await bounded(server.streaming.wait())


def assert_redacted(data, *extra):
    raw = json.dumps(data, ensure_ascii=False)
    for secret in (TOKEN, WS_TOKEN, *extra):
        assert secret not in raw


@offline_ui
async def test_guard_mode_hot_switch(server, runtime, client):
    path = "/api/v1/guard/mode"

    async def switch(mode):
        result = await request(client, "POST", path, json={"mode": mode})
        assert result["ok"] and result["policy"] == runtime.policy.to_dict()
        assert result["overview"]["guard_mode"] == mode
        assert result["overview"]["state"] == "running"

    runtime.update_policy({"filehelper_sandbox": True, "private_whitelist": ["alice", "filehelper"],
                           "group_whitelist": [ROOM], "blacklist": ["bob"]})
    await start(server, client)
    await request(client, "POST", path, 400, json={"mode": "unknown"})
    await switch("paused")
    for thread in ("", "bob", "filehelper", "alice", ROOM):
        assert decide_access(runtime.policy, thread) == (False, "paused")

    # Wait for the actual policy decision before changing the live mode.
    queue = runtime.subscribe()
    try:
        server.push("paused-helper", threadId="filehelper")
        frame = await bounded(queue.get())
        assert frame["type"] == "trace"
        assert frame["data"]["direction"] == "blocked"
        assert frame["data"]["thread"] == "filehelper"
    finally:
        runtime.unsubscribe(queue)

    await switch("sandbox_filehelper")
    server.push("sandbox-alice", threadId="alice")
    server.push("sandbox-helper", threadId="filehelper")
    assert (await server.next_event())["raw_message"] == "sandbox-helper"
    await switch("normal")
    server.push("normal-bob", threadId="bob")
    server.push("normal-alice", threadId="alice")
    server.push("normal-room", threadId=ROOM)
    assert (await server.next_event())["raw_message"] == "normal-alice"
    assert (await server.next_event())["raw_message"] == "normal-room"
    assert runtime.stats["blocked"] == 3


@offline_ui
async def test_snapshots_and_full_rollback(server, runtime, client):
    snapshots = "/api/v1/config/snapshots"
    rollback = "/api/v1/config/rollback"
    assert (await request(client, "GET", snapshots))["items"] == []
    await request(client, "PUT", "/api/policy", json={
        "group_whitelist": [ROOM], "private_whitelist": ["alice"], "blacklist": ["bob"],
    })
    original = runtime.cfg, runtime.policy
    changes = {"self_id": 12345, "token": "changed-agent-secret", "ws_token": "changed-ws-secret"}
    await request(client, "PUT", "/api/config", json=changes)
    items = (await request(client, "GET", snapshots))["items"]
    assert len(items) == 2
    revision = items[0]["revision"]
    await request(client, "PUT", "/api/policy", json={"private_whitelist": ["other"]})
    items = (await request(client, "GET", snapshots))["items"]
    assert len(items) == 3
    assert_redacted(items, changes["token"], changes["ws_token"])
    assert runtime.cfg != original[0] and runtime.policy != original[1]
    await request(client, "POST", rollback, 404, json={"revision": "missing"})
    await request(client, "POST", rollback, 400, json={"revision": "../config"})
    await request(client, "POST", rollback, 400, json={"revision": revision, "reload": "false"})
    result = await request(client, "POST", rollback, json={"revision": revision, "reload": False})
    assert result["ok"] and result["revision"] == revision
    assert (runtime.cfg, runtime.policy) == original
    restored = BridgeRuntime(runtime.config_path)
    assert (restored.cfg, restored.policy) == original


@offline_ui
async def test_config_export_import_preserves_secrets(server, runtime, client):
    async with client.get("/api/v1/config/export") as response:
        assert response.status == 200
        assert response.headers["Content-Disposition"] == 'attachment; filename="wechat-onebot-config.json"'
        payload = await response.json()
    assert_redacted(payload)
    assert payload["config"]["token"] == payload["config"]["ws_token"] == ""
    path = "/api/v1/config/import"
    await request(client, "POST", path, 400, json={"config": {"self_id": None}})
    await request(client, "POST", path, 400, json=[])
    payload["config"]["self_id"] = 98765
    payload["policy"]["private_whitelist"] = ["alice"]
    result = await request(client, "POST", path, json=payload)
    assert result["ok"] and runtime.cfg.self_id == 98765
    assert runtime.policy.private_whitelist == {"alice"}
    assert (runtime.cfg.token, runtime.cfg.ws_token) == (TOKEN, WS_TOKEN)


@offline_ui
async def test_detailed_health(server, runtime, client):
    path = "/api/v1/health/detailed"
    stopped = await request(client, "GET", path)
    assert not stopped["onboarding"]["bridge_running"]
    assert not stopped["onboarding"]["all_ready"]
    await start(server, client)
    running = await request(client, "GET", path)
    assert running["onboarding"]["all_ready"]
    assert running["onboarding"]["policy_mode"] == "sandbox_filehelper"
    for result in (stopped, running):
        assert len(result["checks"]) == result["total"] > 0
        for check in result["checks"]:
            assert check["reason"] and check["fix_hint"] and check["action_page"]


@offline_ui
async def test_connection_does_not_change_config(server, runtime, client):
    path = "/api/v1/test-connection"
    original = runtime.cfg
    success = await request(client, "POST", path)
    assert success["ok"] and success["accounts"][0]["id"] == ACCOUNT["id"]
    assert runtime.cfg is original
    failure = await request(client, "POST", path, json={
        "api_base": server.base + "/missing", "token": "temporary-secret",
    })
    assert "/missing/accounts" in server.paths
    assert not failure["ok"] and failure["fix_hint"]
    assert_redacted(failure, "temporary-secret")
    assert runtime.cfg is original


@offline_ui
async def test_filehelper_probe_target_and_echo(server, runtime, client):
    path = "/api/v1/sandbox/filehelper/test"
    await request(client, "POST", path, 400)
    await start(server, client)
    for target in ("alice", ROOM, None, 0):
        error = await request(client, "POST", path, 400, json={"thread_id": target})
        assert error == {"error": "安全限制：探针测试仅允许发送到文件传输助手 (filehelper)"}
    await request(client, "POST", path, 400, data=b"{")
    assert not server.fake.sent
    result = await request(client, "POST", path, json={"thread_id": " filehelper ", "text": "probe"})
    assert result["ok"] and result["target"] == "filehelper"
    assert server.fake.sent == [{"threadId": "filehelper", "kind": "text", "text": "probe"}]
    own = dict(threadId="filehelper", senderId=ACCOUNT["ownUsername"], direction="outgoing")
    server.push("probe-echo", body="probe", **own)
    server.push("manual", body="manual message", **own)
    assert (await server.next_event())["raw_message"] == "manual message"
    assert runtime.stats["inbound"] == 1
    assert (await request(client, "POST", path))["ok"]
    assert server.fake.sent[-1]["threadId"] == "filehelper"


@offline_ui
async def test_storage_stats_and_clear_cache(server, runtime, client):
    path = "/api/v1/storage/stats"
    clear = "/api/v1/storage/clear-cache"
    root = runtime.cfg.media_cache_dir
    nested = root / "nested"
    nested.mkdir(parents=True)
    (root / "a.png").write_bytes(b"abcd")
    (nested / "b.png").write_bytes(b"ef")
    before = await request(client, "GET", path)
    assert (before["media_files"], before["media_bytes"]) == (2, 6)
    result = await request(client, "POST", clear)
    assert result["ok"] and (result["deleted_files"], result["freed_bytes"]) == (2, 6)
    after = await request(client, "GET", path)
    assert (after["media_files"], after["media_bytes"]) == (0, 0)
    assert root.is_dir() and nested.is_dir() and not list(nested.iterdir())
    runtime.update_config({"media_cache_dir": str(runtime.config_path.parent)})
    await request(client, "POST", clear, 400)
    assert runtime.config_path.is_file()


@offline_ui
async def test_diagnostics_redacts_trace_secrets(server, runtime, client):
    runtime.record_trace({"summary": f"Bearer {TOKEN}", "detail": {"nested": [WS_TOKEN]}})
    async with client.get("/api/v1/diagnostics/export") as response:
        assert response.status == 200
        assert response.headers["Content-Disposition"] == 'attachment; filename="wechat-onebot-diagnostics.json"'
        data = await response.json()
    assert_redacted(data)
    trace = data["recent_traces"][-1]
    assert trace["summary"] == "Bearer ***REDACTED***"
    assert trace["detail"]["nested"] == ["***REDACTED***"]


def test_public_static_files_and_api_auth(offline, tmp_path):
    async def scenario(server):
        root = tmp_path / "webui"
        root.mkdir()
        (root / "style.css").write_text("body {}", encoding="utf-8")
        (root / "private.json").write_text("{}", encoding="utf-8")
        (tmp_path / "outside.js").write_text("secret", encoding="utf-8")
        runtime = BridgeRuntime(tmp_path / "config.json", base_config=server.cfg)
        app = web_ui.create_app(runtime, admin_token="admin")
        with patch.object(web_ui, "WEBUI_INDEX", root / "index.html"):
            async with TestClient(TestServer(app)) as client:
                async with client.get("/static/style.css") as response:
                    assert response.status == 200 and await response.text() == "body {}"
                # Preserve encoded separators so the client cannot normalize traversal away.
                for name in ("..%2Foutside.js", "%2E%2E%5Coutside.js", "private.json", "missing.js"):
                    async with client.get(URL("/static/" + name, encoded=True)) as response:
                        assert response.status == 404
                await request(client, "GET", "/api/overview", 401)
                await request(client, "GET", "/api/v1/config/export", 401)
                await request(client, "POST", "/api/v1/guard/mode", 401, json={"mode": "paused"})
                assert not runtime.policy.paused
                await request(client, "GET", "/api/v1/config/export",
                              headers={"Authorization": "Bearer admin"})

    offline(scenario)
