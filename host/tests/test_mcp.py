import asyncio
import base64
import json

import httpx
from mcp.types import ImageContent, TextContent

from phone_agent.mcp.server import create_server
from phone_agent.web.app import create_app

from .system_fakes import local_runtime


async def test_nine_passive_tools_share_the_real_daemon(
    tmp_path, observation, jpeg, notification, monkeypatch
):
    runtime = local_runtime(tmp_path, observation, jpeg, notification)
    app = create_app(runtime)
    monkeypatch.setenv("HTTP_PROXY", "http://127.0.0.1:1")
    server = create_server(transport=httpx.ASGITransport(app=app))
    assert {t.name for t in await server.list_tools()} == {
        "phone_status",
        "phone_observe",
        "phone_act",
        "phone_open_app",
        "phone_push_media",
        "phone_run_goal",
        "phone_inbox",
        "phone_memory",
        "phone_policy",
    }

    async def invoke(name, **kwargs):
        (content,) = await server.call_tool("phone_" + name, kwargs)
        assert isinstance(content, TextContent)
        return json.loads(content.text)

    async with app.router.lifespan_context(app), asyncio.timeout(5):
        assert (await invoke("status"))["connected"]
        tree, image = await server.call_tool("phone_observe", {})
        assert isinstance(tree, TextContent) and "发送" in tree.text
        assert isinstance(image, ImageContent) and image.mimeType == "image/jpeg"
        assert base64.b64decode(image.data) != jpeg
        _, raw = await server.call_tool("phone_observe", {"annotate_som": False})
        assert base64.b64decode(raw.data) == jpeg
        assert runtime.bus.latest_viewport["som_base64"] == image.data
        assert await server.call_tool(
            "phone_observe", {"include_screenshot": False}
        ) == [tree]
        assert (await invoke("act", action="tap", x=20, y=50))["settle"]["settled"]
        await invoke("act", action="swipe", x=2, y=3, end_x=4, end_y=5)
        await invoke("act", action="global", global_action="back")
        await invoke("open_app", package_name="com.android.settings")
        media = await invoke("push_media", local_path="图.jpg")
        assert media["remote_path"] == "/sdcard/Pictures/PhoneAgent/图.jpg"
        assert runtime.phone.trace == [
            ("tap", 20, 50),
            ("swipe", 2, 3, 4, 5, 360),
            ("global", "back"),
            ("launch", "com.android.settings", None),
            ("media", "图.jpg"),
        ]

        contact = await invoke(
            "memory", action="upsert_contact", platform="p", handle="H"
        )
        assert await invoke("memory", action="list_contacts") == [contact]
        landmark = await invoke(
            "memory",
            action="save_landmark",
            package_name="p",
            landmark_name="主页",
            deep_link="p://home",
        )
        assert await invoke("memory", action="list_landmarks") == [landmark]
        policy = await invoke(
            "policy", action="set", scope_type="app", scope_key="p", mode="observe_only"
        )
        assert policy in await invoke("policy", action="list")

        outcome = await invoke("run_goal", goal="起草回复", max_steps=2)
        run = outcome["run"]
        assert run["source"] == "mcp" and run["status"] == "awaiting_human"
        (draft,) = outcome["approvals"]
        assert draft["run_id"] == run["id"]
        assert draft in await invoke("inbox")
        sent = await invoke(
            "inbox", action="approve", approval_id=draft["id"], edited_text="终稿"
        )
        assert sent["status"] == "executed"
        assert runtime.phone.trace[-1] == ("reply", notification["key"], "终稿")
        assert (await invoke("status"))["pending_approvals"] == 0
        queued = await invoke("run_goal", goal="异步任务", max_steps=2, wait=False)
        assert queued["source"] == "mcp" and queued["id"] != run["id"]
