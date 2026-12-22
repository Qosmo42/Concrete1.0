import asyncio
import re

import pytest
from fastapi.testclient import TestClient

from phone_agent.config import Settings
from phone_agent.daemon.events import EventBus
from phone_agent.daemon.runtime import PhoneAgentRuntime
from phone_agent.web.app import create_app

from .system_fakes import local_runtime


@pytest.fixture
def runtime(tmp_path, observation, jpeg, notification):
    return local_runtime(tmp_path, observation, jpeg, notification)


def test_offline_console_assets_and_boundaries(tmp_path):
    agent = PhoneAgentRuntime(Settings(data_dir=tmp_path), no_device=True)
    with TestClient(create_app(agent)) as client:
        status = client.get("/api/status").json()
        assert not status["connected"] and not status["model_ready"]
        assert (
            status["model"] == "deepseek-flash" and status["reasoning_effort"] == "max"
        )
        index = client.get("/")
        assert "Mission Control" in index.text
        assert "text/html" in index.headers["content-type"]
        assert "https://" not in index.text
        assets = set(re.findall(r"/static/([\w.-]+)", index.text))
        assert {"styles.css", "app.js"} <= assets
        seen = set()
        while assets:
            name = assets.pop()
            seen.add(name)
            asset = client.get("/static/" + name)
            assert asset.status_code == 200 and asset.content
            if name.endswith(".js"):
                assert 'from "http' not in asset.text
                imports = set(re.findall(r'from "\./([\w.-]+)"', asset.text))
                assets.update(imports - seen)
        assert {"deck.js", "trace.js", "steps.js", "memory.js"} <= seen
        assert client.post("/api/observe", json={}).status_code == 503
        assert client.post("/api/runs", json={"goal": "任务"}).status_code == 503
        assert client.get("/api/runs/missing").status_code == 404
        assert client.post("/api/watch/toggle", json={"enabled": 1}).status_code == 422
        assert (
            client.post(
                "/api/runs", json={"source": "watch", "goal": "任务"}
            ).status_code
            == 422
        )
        assert (
            client.post(
                "/api/emergency-stop",
                json={"active": True},
                headers={"Origin": "https://evil.example"},
            ).status_code
            == 403
        )
        assert (
            client.get("/api/status", headers={"Host": "evil.example"}).status_code
            == 400
        )
        assert not client.get("/api/status").json()["takeover_active"]


def test_memory_api_and_policy_invariants(tmp_path):
    runtime = PhoneAgentRuntime(Settings(data_dir=tmp_path), no_device=True)
    with TestClient(create_app(runtime)) as client:
        assert client.get("/api/policies").json()[0]["mode"] == "draft_approval"
        for kind, keys, update in [
            (
                "contacts",
                {"platform": "wechat", "handle": "李"},
                {"notes": "同事", "trust_level": "vip"},
            ),
            ("landmarks", {"package_name": "wechat", "name": "主页"}, {"hint": "后退"}),
            (
                "policies",
                {"scope_type": "contact", "scope_key": "wechat:李"},
                {"mode": "observe_only"},
            ),
        ]:
            path = "/api/" + kind
            row = client.put(path, json={**keys, **update}).json()
            assert {**keys, **update}.items() <= row.items()
            assert row in client.get(path).json()
            assert client.delete(path, params=keys).is_success
            assert row not in client.get(path).json()
        scope = {"scope_type": "global", "scope_key": "*"}
        invalid = {
            **scope,
            "mode": "autonomous",
            "min_reply_delay_s": 10,
            "max_reply_delay_s": 1,
        }
        assert client.put("/api/policies", json=invalid).is_client_error
        assert client.delete("/api/policies", params=scope).is_client_error


def through(ws, end):
    received = {}
    while end not in received:
        event = ws.receive_json()
        received[event["type"]] = event["data"]
    return received


def test_live_trace_approval_execute_once_and_reject(runtime):
    with (
        TestClient(create_app(runtime)) as client,
        client.websocket_connect("/ws/events") as ws,
    ):
        assert ws.receive_json()["data"]["connected"]
        for decision in ("approve", "reject"):
            run = client.post(
                "/api/runs", json={"goal": "起草消息", "source": "web"}
            ).json()
            started = through(ws, "run.started")
            events = started | through(ws, "run.finished")
            assert events["run.started"]["id"] == run["id"]
            assert events["run.reasoning_delta"] == {
                "run_id": run["id"],
                "text": "test-delta",
            }
            assert events["run.step"]["step_no"] == 1
            assert events["run.finished"]["status"] == "awaiting_human"
            assert events["viewport"]["node_count"] == 1
            draft = events["approval.created"]
            assert (
                draft["status"] == "pending"
                and draft in client.get("/api/approvals").json()
            )
            detail = client.get("/api/runs/" + run["id"]).json()
            assert detail["steps"] == [events["run.step"]]
            assert detail["run"] in client.get("/api/runs").json()
            assert client.get("/api/status").json()["pending_approvals"] == 1
            path = "/api/approvals/" + draft["id"] + "/" + decision
            if decision == "approve":
                assert runtime.phone.trace == []
                result = client.post(path, json={"edited_text": "修改稿"}).json()
                assert result["status"] == "executed"
            else:
                result = client.post(path).json()
                assert result["status"] == "rejected"
            assert through(ws, "approval.resolved")["approval.resolved"] == result
            assert client.post(path).status_code == 409
            assert client.get("/api/status").json()["pending_approvals"] == 0
            assert runtime.phone.trace == [
                ("reply", runtime.phone.notification.key, "修改稿")
            ]


def test_observe_act_watch_and_safety(runtime):
    with TestClient(create_app(runtime)) as client:
        assert client.post("/api/watch/toggle", json={"enabled": True}).json()[
            "watch_enabled"
        ]
        assert client.get("/api/notifications").json()["active"][0]["title"] == "张总"
        view = client.post("/api/observe", json={}).json()
        assert view["raw_base64"] != view["som_base64"]
        assert view["screen"]["width"] == 1080
        assert client.post("/api/act", json={"action": "tap"}).status_code == 422

        mcp_tap = {"action": "tap", "source": "mcp", "x": 940, "y": 2210}
        assert (
            client.post("/api/act", json=mcp_tap).json()["status"] == "awaiting_human"
        )
        runtime.phone.obs.tree_hash = "changed"
        assert client.post("/api/act", json=mcp_tap).status_code == 409

        # Human clicks in Mission Control bypass AI trust policies and clock ticks.
        client.put(
            "/api/policies",
            json={
                "scope_type": "app",
                "scope_key": runtime.phone.obs.package_name,
                "mode": "observe_only",
            },
        )
        web_tap = {"action": "tap", "source": "web", "x": 940, "y": 2210}
        assert client.post("/api/act", json=web_tap).json()["status"] == "executed"
        assert runtime.phone.trace == [("tap", 940, 2210)]

        # Package change still blocks stale human clicks.
        runtime.phone.obs.package_name = "com.other.app"
        assert client.post("/api/act", json=web_tap).status_code == 409
        runtime.phone.obs.package_name = "com.tencent.mm"

        runtime.phone.obs.nodes[0].text = "确认支付"
        for path, body in [("observe", {}), ("act", mcp_tap)]:
            response = client.post("/api/" + path, json=body)
            assert response.status_code == 403 and response.json()["kind"] == "payment"
        assert runtime.bus.latest_viewport is None
        assert runtime.phone.trace == [("tap", 940, 2210)]


@pytest.mark.parametrize("stop", [True, False])
def test_stop_or_cancel_live_model(runtime, stop):
    with (
        TestClient(create_app(runtime)) as client,
        client.websocket_connect("/ws/events") as ws,
    ):
        run = client.post("/api/runs", json={"goal": "hold"}).json()
        through(ws, "run.reasoning_delta")
        path = "/api/runs/" + run["id"]
        if stop:

            def takeover(active):
                return client.post(
                    "/api/emergency-stop", json={"active": active}
                ).json()

            assert client.post("/api/watch/toggle", json={"enabled": True}).json()[
                "watch_enabled"
            ]
            stopped = takeover(True)
            assert stopped["takeover_active"] and not stopped["watch_enabled"]
            assert (
                client.post("/api/watch/toggle", json={"enabled": True}).status_code
                == 409
            )
            assert client.post("/api/runs", json={"goal": "新任务"}).status_code == 409
            assert (
                client.post(
                    "/api/act", json={"action": "tap", "source": "mcp", "x": 1, "y": 2}
                ).status_code
                == 409
            )
            assert not takeover(False)["takeover_active"]
        else:
            assert client.post(path + "/cancel").json()["status"] == "cancelled"
        assert through(ws, "run.finished")["run.finished"]["status"] == "cancelled"
        assert client.get(path).json()["run"]["status"] == "cancelled"
        assert not runtime.missions.active and not runtime.phone.trace
        assert runtime.arbiter.holder is None


async def test_disconnect_cancels_active_run_and_clears_viewport(runtime):
    async with create_app(runtime).router.lifespan_context(None), asyncio.timeout(3):
        run = runtime.submit("hold", "web")
        await runtime.model.started.wait()
        assert runtime.bus.latest_viewport
        await runtime.phone.stream.put(None)
        await runtime._watch_task
        assert not runtime.connected
        assert runtime.bus.latest_viewport is None
        assert runtime.store.get_run(run.id).status == "cancelled"


def test_slow_websocket_does_not_block_other_subscribers():
    bus = EventBus(capacity=2)
    with bus.subscribe() as slow, bus.subscribe() as fast:
        for i in range(8):
            bus.publish("status", {"i": i})
            assert fast.get_nowait()["data"]["i"] == i
        assert [slow.get_nowait()["data"]["i"] for _ in range(2)] == [6, 7]
    bus.publish("status", {})
    assert fast.empty() and slow.empty()
