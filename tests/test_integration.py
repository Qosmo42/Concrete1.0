"""Integration tests: config flow, entities, tolerance for lost replies, commands."""
from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest
from pytest_homeassistant_custom_component.common import MockConfigEntry, async_fire_time_changed

from homeassistant import config_entries
from homeassistant.const import CONF_IP_ADDRESS, CONF_NAME, CONF_PORT, STATE_UNAVAILABLE
from homeassistant.core import HomeAssistant
from homeassistant.data_entry_flow import FlowResultType
from homeassistant.util import dt as dt_util

from custom_components.vento_v1.api import VentoError, parse_status
from custom_components.vento_v1.const import DOMAIN, SCAN_INTERVAL

STUE = parse_status(bytes.fromhex(
    "6d 61 73 74 65 72 03 01 09 00 0c 00 13 00 0d 00 1a 00 04 02 05 00 06 01 08 2b 0e 00 00 00 12 00 14 00 25 00"))

CLIENT = "custom_components.vento_v1.api.VentoClient"


@pytest.fixture(autouse=True)
def auto_enable_custom_integrations(enable_custom_integrations):
    yield


async def _setup(hass: HomeAssistant):
    entry = MockConfigEntry(
        domain=DOMAIN, title="Vento Stue",
        data={CONF_NAME: "Vento Stue", CONF_IP_ADDRESS: "192.168.107.72", CONF_PORT: 4000},
        unique_id="192.168.107.72:4000",
    )
    entry.add_to_hass(hass)
    await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    return entry


async def test_config_flow(hass: HomeAssistant):
    result = await hass.config_entries.flow.async_init(DOMAIN, context={"source": config_entries.SOURCE_USER})
    assert result["type"] is FlowResultType.FORM
    with patch(f"{CLIENT}.get_status", AsyncMock(return_value=STUE)), \
         patch(f"{CLIENT}.set_power", AsyncMock()):
        result = await hass.config_entries.flow.async_configure(
            result["flow_id"], {CONF_NAME: "Vento Stue", CONF_IP_ADDRESS: "192.168.107.72", CONF_PORT: 4000})
        await hass.async_block_till_done()
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert result["data"][CONF_IP_ADDRESS] == "192.168.107.72"


async def test_config_flow_cannot_connect(hass: HomeAssistant):
    result = await hass.config_entries.flow.async_init(DOMAIN, context={"source": config_entries.SOURCE_USER})
    with patch(f"{CLIENT}.get_status", AsyncMock(side_effect=VentoError("x"))):
        result = await hass.config_entries.flow.async_configure(
            result["flow_id"], {CONF_NAME: "x", CONF_IP_ADDRESS: "10.0.0.1", CONF_PORT: 4000})
    assert result["errors"] == {"base": "cannot_connect"}


async def test_entities_and_tolerance(hass: HomeAssistant):
    status = AsyncMock(return_value=STUE)
    with patch(f"{CLIENT}.get_status", status):
        await _setup(hass)
        fan = hass.states.get("fan.vento_stue")
        assert fan.state == "on"
        assert fan.attributes["percentage"] == 66
        assert fan.attributes["preset_mode"] == "heat_recovery"
        assert hass.states.get("sensor.vento_stue_humidity").state == "43"
        assert hass.states.get("sensor.vento_stue_operation_mode").state == "normal"
        assert hass.states.get("binary_sensor.vento_stue_alarm").state == "off"
        assert hass.states.get("binary_sensor.vento_stue_filter").state == "off"
        assert hass.states.get("switch.vento_stue_boost").state == "off"

        # Two lost polls keep the last state, the third makes it unavailable.
        status.side_effect = VentoError("timeout")
        now = dt_util.utcnow()
        for n in (1, 2):
            async_fire_time_changed(hass, now + SCAN_INTERVAL * n)
            await hass.async_block_till_done()
            assert hass.states.get("fan.vento_stue").state == "on"
        async_fire_time_changed(hass, now + SCAN_INTERVAL * 3)
        await hass.async_block_till_done()
        assert hass.states.get("fan.vento_stue").state == STATE_UNAVAILABLE

        # Recovery
        status.side_effect = None
        async_fire_time_changed(hass, now + SCAN_INTERVAL * 4)
        await hass.async_block_till_done()
        assert hass.states.get("fan.vento_stue").state == "on"


async def test_cooking_commands(hass: HomeAssistant):
    with patch(f"{CLIENT}.get_status", AsyncMock(return_value=STUE)), \
         patch(f"{CLIENT}.set_speed_and_airflow", AsyncMock()) as both, \
         patch(f"{CLIENT}.set_airflow", AsyncMock()) as airflow, \
         patch(f"{CLIENT}.set_power", AsyncMock()) as power:
        await _setup(hass)
        await hass.services.async_call(
            "fan", "turn_on",
            {"entity_id": "fan.vento_stue", "percentage": 100, "preset_mode": "ventilation"},
            blocking=True)
        both.assert_awaited_once_with(3, 0)
        power.assert_not_awaited()  # already on, no toggle
        await hass.services.async_call(
            "fan", "set_preset_mode", {"entity_id": "fan.vento_stue", "preset_mode": "air_supply"},
            blocking=True)
        airflow.assert_awaited_once_with(2)
