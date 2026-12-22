import json
import secrets
from base64 import b64encode
from contextlib import asynccontextmanager

import pytest
from typer.testing import CliRunner

from phone_agent import cli
from phone_agent.device.controller import PhoneController
from phone_agent.device.protocol import PortalRpcError, Posted, RpcError


class PortalScript:
    def __init__(self, *responses):
        self.responses = iter(responses)
        self.calls = []

    async def call(self, method, params=None, *, timeout_s=10):
        self.calls.append((method, params))
        response = next(self.responses)
        if isinstance(response, PortalRpcError):
            raise response
        return response


class Capture:
    def __init__(self, jpeg):
        self.jpeg = jpeg
        self.calls = 0

    async def screencap_jpeg(self):
        self.calls += 1
        return self.jpeg


async def test_adb_only_on_cooldown(observation, jpeg):
    screenshot = {
        "width": 488,
        "height": 1080,
        "mime": "image/jpeg",
        "base64": b64encode(jpeg).decode("ascii"),
    }
    portal = PortalScript(
        observation,
        observation | {"screenshot": screenshot},
        observation | {"screenshot_error": "SCREENSHOT_SECURE_WINDOW"},
        observation | {"screenshot_error": "SCREENSHOT_COOLDOWN"},
    )
    adb = Capture(jpeg)
    phone = PhoneController(portal, adb)
    tree = await phone.observe(include_screenshot=False)
    assert tree.raw_jpeg is None and tree.som_jpeg is None
    success = await phone.observe(annotate_som=False)
    assert success.raw_jpeg == jpeg and success.som_jpeg is None
    with pytest.raises(PortalRpcError) as info:
        await phone.observe()
    assert info.value.code == -32011
    assert info.value.message == "SCREENSHOT_SECURE_WINDOW"
    assert adb.calls == 0
    fallback = await phone.observe()
    assert fallback.result.screenshot_error == "SCREENSHOT_COOLDOWN"
    assert fallback.raw_jpeg == jpeg
    assert fallback.som_jpeg.startswith(b"\xff\xd8") and fallback.som_jpeg != jpeg
    assert adb.calls == 1
    assert portal.calls == [
        ("ui.observe", {"include_screenshot": requested})
        for requested in [False, True, True, True]
    ]


async def test_every_ui_action_waits_for_idle_once():
    idle = {"settled": True, "elapsed_ms": 312, "event_count": 3}
    ok = {"ok": True}
    portal = PortalScript(*([ok, idle] * 6), ok | {"method": "set_text"}, idle)
    phone = PhoneController(portal, Capture(None))
    await phone.tap_node("snap-1", 6)
    await phone.tap(10, 20)
    await phone.long_press(20, 35)
    await phone.swipe(5, 9, 55, 99)
    await phone.global_action("back")
    await phone.launch_app("dev.phoneagent.portal")
    result, settled = await phone.input_text("中文", "snap-2", 3, clear=True)
    assert result.method == "set_text" and settled.model_dump() == idle
    assert portal.calls[::2] == [
        ("action.tap_node", {"snapshot_id": "snap-1", "node_id": 6}),
        ("action.tap", {"x": 10, "y": 20, "duration_ms": 55}),
        ("action.long_press", {"x": 20, "y": 35, "duration_ms": 650}),
        (
            "action.swipe",
            {"start_x": 5, "start_y": 9, "end_x": 55, "end_y": 99, "duration_ms": 360},
        ),
        ("action.global", {"action": "back"}),
        ("app.launch", {"package_name": "dev.phoneagent.portal"}),
        (
            "action.input_text",
            {
                "text": "中文",
                "snapshot_id": "snap-2",
                "node_id": 3,
                "clear": True,
                "submit": False,
            },
        ),
    ]
    assert portal.calls[1::2] == [
        ("ui.wait_idle", {"quiet_ms": 250, "timeout_ms": 4000}),
        ("ui.wait_idle", {"quiet_ms": 250, "timeout_ms": 4000}),
        ("ui.wait_idle", {"quiet_ms": 250, "timeout_ms": 4000}),
        ("ui.wait_idle", {"quiet_ms": 250, "timeout_ms": 4000}),
        ("ui.wait_idle", {"quiet_ms": 250, "timeout_ms": 4000}),
        ("ui.wait_idle", {"quiet_ms": 450, "timeout_ms": 5000}),
        ("ui.wait_idle", {"quiet_ms": 250, "timeout_ms": 4000}),
    ]


async def test_failed_action_propagates_without_resending():
    portal = PortalScript(
        PortalRpcError(RpcError(code=-32004, message="ACTION_FAILED"))
    )
    phone = PhoneController(portal, Capture(None))
    with pytest.raises(PortalRpcError, match="ACTION_FAILED"):
        await phone.input_text("内容")
    assert portal.calls == [
        ("action.input_text", {"text": "内容", "clear": False, "submit": False})
    ]


def test_cli_device_selection(monkeypatch, observation, jpeg, tmp_path, notification):
    ping = {
        "ok": True,
        "version": "0.1.0",
        "a11y_connected": True,
        "notif_connected": True,
        "sdk_int": 34,
        "screen": {"width": 1080, "height": 2388, "rotation": 0},
    }
    posted = Posted(
        jsonrpc="2.0", method="event.notification_posted", params=notification
    )

    class CliPortal(PortalScript):
        async def events(self):
            yield posted

    portal = CliPortal(
        observation
        | {
            "screenshot": {
                "width": 488,
                "height": 1080,
                "mime": "image/jpeg",
                "base64": b64encode(jpeg).decode("ascii"),
            }
        },
        observation,
        {"ok": True, "method": "clipboard_paste"},
        {"settled": True, "elapsed_ms": 250, "event_count": 0},
        ping,
        ping,
        ping,
    )

    commands = []
    token = secrets.token_urlsafe()

    class AdbTrace(cli.AdbShell):
        async def _run(self, *args):
            commands.append((*self._command, *args))
            return {"forward": b"", "shell": f"Row: 0 token={token}".encode()}[args[0]]

    @asynccontextmanager
    async def client(bearer):
        assert bearer == token
        yield portal

    monkeypatch.setattr(cli, "AdbShell", AdbTrace)
    monkeypatch.setattr(cli, "PortalClient", client)
    runner = CliRunner()
    inspect = runner.invoke(
        cli.app, ["inspect", "--out", str(tmp_path), "--serial", "A"]
    )
    assert inspect.exit_code == 0, inspect.exception
    assert (tmp_path / "raw.jpg").read_bytes() == jpeg
    assert (tmp_path / "som.jpg").read_bytes().startswith(b"\xff\xd8")
    assert "发送" in (tmp_path / "tree.txt").read_text(encoding="utf-8")
    result = runner.invoke(
        cli.app, ["input", "-s", "B", "--text", "你好", "--node", "1", "--clear"]
    )
    assert result.exit_code == 0, result.exception
    assert "clipboard_paste" in result.output
    assert portal.calls[1:3] == [
        ("ui.observe", {"include_screenshot": False}),
        (
            "action.input_text",
            {
                "text": "你好",
                "snapshot_id": "snap-17",
                "node_id": 1,
                "clear": True,
                "submit": False,
            },
        ),
    ]
    for args, payload in [
        (["ping", "-s", "C"], ping),
        (["watch-notifs", "--serial", "D"], posted.model_dump()),
        (["ping"], ping),
    ]:
        result = runner.invoke(cli.app, args)
        assert result.exit_code == 0, result.exception
        assert json.loads(result.output) == payload
    for index, serial in enumerate(["A", "B", "C", "D", None]):
        adb = ("adb", "-s", serial) if serial else ("adb",)
        assert commands[index * 2 : index * 2 + 2] == [
            (*adb, "forward", "tcp:18765", "tcp:18765"),
            (
                *adb,
                "shell",
                "content query --uri content://dev.phoneagent.portal/token",
            ),
        ]
