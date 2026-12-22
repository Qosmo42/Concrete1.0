import asyncio
from unittest.mock import AsyncMock, patch

import pytest
from typer.testing import CliRunner

from phone_agent.cli import app
from phone_agent.config import Settings
from phone_agent.daemon.errors import DeviceOffline
from phone_agent.daemon.ownership import claim_device
from phone_agent.daemon.runtime import PhoneAgentRuntime
from phone_agent.daemon.watch import WatchDaemon
from phone_agent.device.adb import AdbShell
from phone_agent.device.protocol import Posted

from .system_fakes import local_runtime


def test_exclusive_runtime_ownership(monkeypatch, tmp_path):
    monkeypatch.setattr("tempfile.tempdir", str(tmp_path))
    with claim_device("demo:1", 18765):
        with (
            pytest.raises(DeviceOffline, match="already owned"),
            claim_device("demo:1", 18766),
        ):
            pytest.fail("Second owner of the same device")
        with (
            pytest.raises(DeviceOffline, match="already owned"),
            claim_device("demo:2", 18765),
        ):
            pytest.fail("Forwarding port rebound")
        with claim_device("demo:2", 18766):
            assert (tmp_path / "phone-agent-locks").is_dir()
    with claim_device("demo:1", 18765):
        assert (tmp_path / "phone-agent-locks").is_dir()


async def test_offline_start_releases_failed_forward(monkeypatch, tmp_path, caplog):
    monkeypatch.setattr("tempfile.tempdir", str(tmp_path))
    agent = PhoneAgentRuntime(Settings(data_dir=tmp_path))
    adb = AsyncMock(side_effect=[b"demo-1\r\n", RuntimeError("forward refused")])
    with patch.object(AdbShell, "_run", adb):
        await agent.start()
    assert not agent.connected and agent.serial == "demo-1"
    assert "forward refused" in caplog.text
    adb.assert_any_await("get-serialno")
    adb.assert_any_await("forward", "tcp:18765", "tcp:18765")
    with claim_device("demo-1", 18765), pytest.raises(DeviceOffline):
        agent.submit("task", "web")
    await agent.close()


async def test_model_failure_and_queued_takeover(
    tmp_path, observation, jpeg, notification
):
    runtime = local_runtime(tmp_path, observation, jpeg, notification)
    await runtime.start()
    try:
        runtime.model.complete = AsyncMock(side_effect=ValueError("bad tool call"))
        run = runtime.submit("fail", "web")
        await runtime.missions.active[run.id].task
        assert runtime.store.get_run(run.id).status == "failed"
        runtime.model.complete.assert_awaited_once()
        first = runtime.submit("waiting", "mcp")
        second = runtime.submit("waiting", "watch")
        await runtime.emergency_stop(True)
        assert not runtime.missions.active
        assert {runtime.store.get_run(r.id).status for r in (first, second)} == {
            "cancelled"
        }
        assert not runtime.phone.trace
    finally:
        await runtime.close()


async def test_manual_operations_without_api_key(
    tmp_path, observation, jpeg, notification
):
    runtime = local_runtime(tmp_path, observation, jpeg, notification)
    runtime.model = None
    await runtime.start()
    try:
        assert runtime.connected and not runtime.status()["model_ready"]
        with pytest.raises(DeviceOffline, match="DEEPSEEK_API_KEY"):
            runtime.submit("需要模型", "cli")
        assert runtime.require_kernel() is not None
        await runtime.watch.set_enabled(True)
        assert runtime.status()["watch_enabled"]
    finally:
        await runtime.close()


async def test_watch_post_to_edited_approval(tmp_path, observation, jpeg, notification):
    agent = local_runtime(tmp_path, observation, jpeg, notification)
    agent.watch = WatchDaemon(agent.store, agent.bus, agent.submit, 0, 15)
    await agent.start()
    try:
        await agent.watch.set_enabled(True)
        with agent.bus.subscribe() as events:
            await agent.phone.stream.put(
                Posted(
                    jsonrpc="2.0",
                    method="event.notification_posted",
                    params=notification,
                )
            )
            seen = {}
            async with asyncio.timeout(3):
                while "run.finished" not in seen:
                    event = await events.get()
                    seen[event["type"]] = event["data"]
            assert seen["notification.batch"]["conversation_key"] == "张总"
            assert seen["run.started"]["source"] == "watch"
            assert seen["run.started"]["goal"] == "Watch · com.tencent.mm · 张总"
            assert notification["text"] in agent.model.goal
            assert seen["run.finished"]["status"] == "awaiting_human"
            proposal = seen["approval.created"]
            assert proposal["conversation_key"] == "张总"
            assert not agent.phone.trace
            result = await agent.approve(proposal["id"], "周五发您。")
            assert result.status == "executed"
            assert agent.phone.trace == [("reply", notification["key"], "周五发您。")]
            rows = agent.store.recent_messages(notification["package_name"], "张总")
            assert [row.direction for row in rows] == ["inbound", "inbound", "outbound"]
            assert rows[-1].body == "周五发您。"
    finally:
        await agent.close()


def test_cli_foreground_streams_and_exits(tmp_path, observation, jpeg, notification):
    runtime = local_runtime(tmp_path, observation, jpeg, notification)
    with (
        patch.object(Settings, "from_env", return_value=runtime.settings),
        patch("phone_agent.daemon.runtime.PhoneAgentRuntime", return_value=runtime),
    ):
        result = CliRunner().invoke(
            app, ["run", "起草回复", "-s", "phone-1", "--max-steps", "2"]
        )
    assert result.exit_code == 0, result.output
    assert runtime.settings.device_serial == "phone-1"
    assert "test-delta" in result.output and "awaiting_human" in result.output
    assert "reply_notification" in result.output
    assert not runtime.phone.trace


@pytest.mark.parametrize("transport", ["stdio", "streamable-http"])
def test_cli_mcp_transports(transport):
    args = ["mcp"] if transport == "stdio" else ["mcp", "--transport", transport]
    with patch("phone_agent.mcp.server.create_server") as create:
        result = CliRunner().invoke(app, args)
    assert result.exit_code == 0, result.output
    create.assert_called_once_with("http://127.0.0.1:18780", "127.0.0.1", 18781)
    create.return_value.run.assert_called_once_with(transport=transport)
