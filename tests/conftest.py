"""Exact-release Home Assistant fixtures with synthetic configuration."""

import asyncio
from pathlib import Path
from unittest.mock import Mock

import pytest

from .helpers import UID, reports


@pytest.fixture
def hass_config_dir(tmp_path):
    """Resolve the repository integration through HA's custom component loader."""
    (tmp_path / "custom_components").symlink_to(
        Path(__file__).resolve().parents[1] / "custom_components",
        target_is_directory=True,
    )
    return str(tmp_path)


@pytest.fixture(autouse=True)
def mqtt_cooldowns(monkeypatch):
    """Run HA's real subscription processing without broker batching delays."""
    for name in (
        "INITIAL_SUBSCRIBE_COOLDOWN",
        "DISCOVERY_COOLDOWN",
        "SUBSCRIBE_COOLDOWN",
        "UNSUBSCRIBE_COOLDOWN",
    ):
        monkeypatch.setattr(f"homeassistant.components.mqtt.client.{name}", 0.0)


@pytest.fixture
async def mqtt_mock(mqtt_mock, mqtt_client_mock):
    """Simulate closing the transport socket when Core unloads MQTT."""

    def disconnect():
        mqtt_client_mock.on_socket_close(
            mqtt_client_mock, None, Mock(fileno=Mock(return_value=-1))
        )
        return 0

    mqtt_client_mock.disconnect.side_effect = disconnect
    return mqtt_mock


@pytest.fixture
def wait_reports(hass, mqtt_mock, mqtt_client_mock):
    """Wait for Core to finish its actual SUBACK and publish sequence."""
    reported = asyncio.Event()
    publish = mqtt_client_mock.publish.side_effect

    def publish_and_notify(topic, payload, qos, retain, properties=None):
        result = publish(topic, payload, qos, retain, properties)
        if topic.endswith("/cmnd/report"):
            reported.set()
        return result

    mqtt_client_mock.publish.side_effect = publish_and_notify

    async def wait(count, base=f"dc1/{UID}"):
        async with asyncio.timeout(3):
            while reports(mqtt_mock, base) < count:
                reported.clear()
                await reported.wait()
        await hass.async_block_till_done()
        assert reports(mqtt_mock, base) == count

    return wait
