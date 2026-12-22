"""Exercise MQTT, config flows and entities through Home Assistant."""

import asyncio
from datetime import timedelta
from unittest.mock import call

import pytest
from homeassistant.config_entries import SOURCE_RECONFIGURE, SOURCE_USER
from homeassistant.data_entry_flow import FlowResultType
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.util import dt as dt_util
from pytest_homeassistant.common import async_fire_time_changed

from .helpers import (
    DOMAIN,
    ENERGY,
    HEARTBEAT,
    SENSORS,
    UID,
    add_entry,
    receive,
    reports,
    setup,
)


@pytest.mark.parametrize(
    ("uid", "name"),
    [
        ("fixture_strip_b", "测试插排乙"),
        (UID, "Fixture's Desk"),
        ("fixture_strip_c", "Test Strip C"),
    ],
)
async def test_canonical_ids(hass, mqtt_mock, uid, name):
    entry = add_entry(hass, uid, name=name)
    await setup(hass, entry)
    records = er.async_entries_for_config_entry(er.async_get(hass), entry.entry_id)
    expected = {f"switch.{uid}_switch_{channel}" for channel in range(1, 5)}
    expected.update(
        f"sensor.{uid}_{field}"
        for field in (*SENSORS, "rssi", "ip", "uptime", "free_memory")
    )
    assert {record.entity_id for record in records} == expected
    assert {r.entity_id for r in records if r.disabled} == {
        f"sensor.{uid}_uptime",
        f"sensor.{uid}_free_memory",
    }


async def test_flows_and_reload(hass, mqtt_mock, wait_reports):
    configs = hass.config_entries
    flow = await configs.flow.async_init(DOMAIN, context={"source": SOURCE_USER})
    assert flow["type"] is FlowResultType.FORM
    result = await configs.flow.async_configure(
        flow["flow_id"],
        {
            "uid": " bad/#",
            "topic_prefix": "dc1/#",
            "mac": "not a mac",
        },
    )
    assert set(result["errors"]) == {"uid", "topic_prefix", "mac"}
    result = await configs.flow.async_configure(
        flow["flow_id"],
        {
            "uid": UID,
            "name": "书桌",
            "topic_prefix": "lab/dc1",
            "mac": HEARTBEAT["mac"],
        },
    )
    assert result["type"] is FlowResultType.CREATE_ENTRY
    entry = result["result"]
    await hass.async_block_till_done()
    await wait_reports(1, f"lab/dc1/{UID}")
    assert entry.data["mac"] == "02:11:22:33:44:51"
    switch_id = f"switch.{UID}_switch_3"
    registry = er.async_get(hass)
    primary_key = registry.async_get(switch_id).id

    result = await configs.flow.async_init(
        DOMAIN, context={"source": SOURCE_RECONFIGURE, "entry_id": entry.entry_id}
    )
    assert "uid" not in {key.schema for key in result["data_schema"].schema}
    result = await configs.flow.async_configure(
        result["flow_id"],
        {
            "name": "Demo's Strip",
            "topic_prefix": "staging",
            "mac": HEARTBEAT["mac"],
        },
    )
    assert result["reason"] == "reconfigure_successful"
    await hass.async_block_till_done()
    assert entry.title == "Demo's Strip"
    assert registry.async_get(switch_id).id == primary_key
    await wait_reports(1, f"staging/{UID}")
    await receive(hass, "tele/availability", "online", base=f"lab/dc1/{UID}")
    assert hass.states.get(switch_id).state == "unavailable"

    result = await configs.options.async_init(entry.entry_id)
    options = dict(
        poll_interval=0,
        max_voltage_guard=240,
        max_power_guard=1800,
        max_energy_jump_kwh=2,
    )
    assert (await configs.options.async_configure(result["flow_id"], options))[
        "type"
    ] is FlowResultType.CREATE_ENTRY
    await hass.async_block_till_done()
    assert entry.options == options
    await wait_reports(2, f"staging/{UID}")
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(hours=1))
    await hass.async_block_till_done()
    assert reports(mqtt_mock, f"staging/{UID}") == 2


@pytest.mark.parametrize("topic", ["availability", "HEARTBEAT", "energy"])
async def test_mqtt_discovery(hass, mqtt_mock, wait_reports, topic):
    await receive(hass, f"tele/{topic}", "synthetic", base="dc1/DC1_LAB")
    flows = hass.config_entries.flow.async_progress_by_handler(DOMAIN)
    assert len(flows) == 1
    assert flows[0]["context"]["source"] == "mqtt"
    result = await hass.config_entries.flow.async_configure(
        flows[0]["flow_id"], {"name": "实验"}
    )
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert result["result"].unique_id == "dc1_lab"
    assert result["result"].data["uid"] == "DC1_LAB"
    await hass.async_block_till_done()
    await wait_reports(1, "dc1/DC1_LAB")
    await receive(hass, "tele/availability", "online", base="dc1/DC1_LAB")
    assert not hass.config_entries.flow.async_progress_by_handler(DOMAIN)
    result = await hass.config_entries.flow.async_init(
        DOMAIN,
        context={"source": SOURCE_USER},
        data={"uid": "dc1_lab"},
    )
    assert result["reason"] == "already_configured"


async def test_lifecycle_and_relay_commands(hass, mqtt_mock, wait_reports):
    entry = add_entry(hass)
    await setup(hass, entry)
    switch = f"switch.{UID}_switch_3"
    await wait_reports(1)
    assert hass.states.get(switch).state == "unavailable"
    await receive(hass, "tele/availability", " ONLINE ", retain=True)
    await receive(hass, "homeassistant/status", "online", base="", retain=True)
    assert reports(mqtt_mock) == 1
    assert hass.states.get(switch).state == "unknown"
    await receive(hass, "stat/power3", "off")
    await hass.services.async_call(
        "switch", "turn_on", {"entity_id": switch}, blocking=True
    )
    assert mqtt_mock.async_publish.call_args.args == (
        f"dc1/{UID}/cmnd/power3",
        "on",
        0,
        False,
    )
    assert hass.states.get(switch).state == "off"
    await receive(hass, "stat/power3", "on")
    await receive(hass, "stat/power3", "toggle")
    await receive(hass, "stat/power3", "off", retain=True)
    assert hass.states.get(switch).state == "on"
    await hass.services.async_call(
        "switch", "turn_off", {"entity_id": switch}, blocking=True
    )
    assert mqtt_mock.async_publish.call_args.args == (
        f"dc1/{UID}/cmnd/power3",
        "off",
        0,
        False,
    )
    await receive(hass, "tele/availability", " offline ")
    assert all(
        hass.states.get(record.entity_id).state == "unavailable"
        for record in er.async_entries_for_config_entry(
            er.async_get(hass), entry.entry_id
        )
        if not record.disabled
    )
    await receive(hass, "tele/availability", "garbage")
    assert hass.states.get(switch).state == "unavailable"
    await receive(hass, "tele/availability", "Online")
    await receive(hass, "tele/availability", "online")
    assert reports(mqtt_mock) == 2
    await receive(hass, "homeassistant/status", "online", base="")
    await receive(hass, "homeassistant/status", "online", base="")
    assert reports(mqtt_mock) == 3
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=301))
    await hass.async_block_till_done()
    assert reports(mqtt_mock) == 4
    assert await hass.config_entries.async_unload(entry.entry_id)
    await hass.async_block_till_done()
    await receive(hass, "homeassistant/status", "online", base="")
    await receive(hass, "tele/availability", "online")
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(hours=1))
    await hass.async_block_till_done()
    assert reports(mqtt_mock) == 4
    assert [
        c for c in mqtt_mock.async_publish.call_args_list if "/cmnd/power" in c.args[0]
    ] == [
        call(f"dc1/{UID}/cmnd/power3", "on", 0, False, message_expiry_interval=None),
        call(f"dc1/{UID}/cmnd/power3", "off", 0, False, message_expiry_interval=None),
    ]
    assert all(
        "/cmnd/clear" not in c.args[0] for c in mqtt_mock.async_publish.call_args_list
    )


async def test_initial_report_waits_for_last_broker_ack(
    hass, mqtt_mock, mqtt_client_mock, wait_reports
):
    last_ack_pending = asyncio.Event()
    broker_subscribe = mqtt_client_mock.subscribe.side_effect
    broker_ack = mqtt_client_mock.on_subscribe
    withheld = []
    energy_topic = f"dc1/{UID}/tele/energy"

    def hold_energy_ack(topics, *args, **kwargs):
        if topics == energy_topic or (
            isinstance(topics, list)
            and any(topic == energy_topic for topic, _ in topics)
        ):

            def capture_ack(*ack_args):
                withheld.append(ack_args)
                last_ack_pending.set()

            mqtt_client_mock.on_subscribe = capture_ack
            try:
                return broker_subscribe(topics, *args, **kwargs)
            finally:
                mqtt_client_mock.on_subscribe = broker_ack
        return broker_subscribe(topics, *args, **kwargs)

    mqtt_client_mock.subscribe.side_effect = hold_energy_ack
    await setup(hass, add_entry(hass))
    await asyncio.wait_for(last_ack_pending.wait(), timeout=3)
    try:
        await receive(hass, "tele/availability", "online", retain=True)
        await receive(hass, "tele/energy", ENERGY | {"total": "32.125"}, retain=True)
        assert hass.states.get(f"sensor.{UID}_total_energy").state == "unknown"
        assert reports(mqtt_mock) == 0
    finally:
        for ack in withheld:
            broker_ack(*ack)
    await wait_reports(1)


async def test_energy_guards_and_restore(hass, mqtt_mock, wait_reports, caplog):
    entry = add_entry(hass)
    await setup(hass, entry)
    await wait_reports(1)
    await receive(hass, "tele/availability", "online")
    total_id = f"sensor.{UID}_total_energy"
    today_id = f"sensor.{UID}_today_energy"
    stale = ENERGY | {"total": "32.125", "power": "999"}
    await receive(hass, "tele/energy", stale, retain=True)
    assert hass.states.get(total_id).state == "unknown"
    assert hass.states.get(today_id).state == "unknown"
    await receive(hass, "tele/energy", ENERGY)
    for suffix, field in SENSORS.items():
        state = hass.states.get(f"sensor.{UID}_{suffix}").state
        if field == "starttime":
            assert state == ENERGY[field]
        else:
            assert float(state) == float(ENERGY[field])
    factor = hass.states.get(f"sensor.{UID}_power_factor")
    assert "unit_of_measurement" not in factor.attributes
    assert factor.attributes["device_class"] == "power_factor"
    assert (
        hass.states.get(f"sensor.{UID}_yesterday_energy").attributes.get("state_class")
        is None
    )
    assert (
        hass.states.get(f"sensor.{UID}_reactive_power").attributes[
            "unit_of_measurement"
        ]
        == "var"
    )

    await receive(hass, "tele/energy", "{bad")
    await receive(hass, "tele/energy", ["not an object"])
    await receive(
        hass,
        "tele/energy",
        {
            "total": "92.626",
            "today": "0",
            "voltage": "301",
            "current": "26",
            "power": "4001",
            "factor": "1.1",
            "apparent_power": "nan",
            "reactive_power": "-inf",
            "yesterday": "0.095",
            "starttime": "invalid",
        },
    )
    assert hass.states.get(total_id).state == "42.625"
    assert float(hass.states.get(today_id).state) == 0
    assert hass.states.get(f"sensor.{UID}_yesterday_energy").state == "0.095"
    assert "total energy change" in caplog.text
    for field in (
        "voltage",
        "current",
        "power",
        "factor",
        "apparent_power",
        "reactive_power",
    ):
        assert f"energy field {field}" in caplog.text
    await receive(hass, "tele/energy", {"total": "42.6241"})
    await receive(hass, "tele/energy", {"total": "42.6232"})
    assert hass.states.get(total_id).state == "42.625"

    await receive(hass, "tele/availability", "offline")
    assert await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    await wait_reports(3)
    count = reports(mqtt_mock)
    await receive(hass, "tele/energy", stale, retain=True)
    await receive(hass, "tele/energy", stale, retain=True)
    assert reports(mqtt_mock) == count + 1
    await receive(hass, "tele/availability", "online", retain=True)
    assert hass.states.get(total_id).state == "42.625"
    assert float(hass.states.get(today_id).state) == 0
    assert hass.states.get(f"sensor.{UID}_power").state == "unknown"
    await receive(hass, "tele/energy", {"total": "42.750", "power": "4"})
    assert float(hass.states.get(total_id).state) == 42.750


@pytest.mark.parametrize("preconfigure_mac", [False, True])
async def test_heartbeat_and_unifi_device_identity(
    hass, mqtt_mock, hass_ws_client, preconfigure_mac
):
    from homeassistant.components.config import device_registry
    from pytest_homeassistant.common import MockConfigEntry

    device_registry.async_setup(hass)
    websocket = await hass_ws_client()
    unifi = MockConfigEntry(domain="unifi")
    unifi.add_to_hass(hass)
    registry = dr.async_get(hass)
    mac = (dr.CONNECTION_NETWORK_MAC, "02:11:22:33:44:51")
    unifi_device = registry.async_get_or_create(
        config_entry_id=unifi.entry_id,
        connections={mac},
        name="Synthetic UniFi",
    )
    entry = add_entry(hass, mac=mac[1] if preconfigure_mac else "")
    await setup(hass, entry)
    device = registry.async_get_device_by_identifier((DOMAIN, UID), entry.entry_id)
    assert (mac in device.connections) is preconfigure_mac
    await receive(hass, "tele/availability", "online")
    await receive(hass, "tele/HEARTBEAT", HEARTBEAT)
    updated = registry.async_get(device.id)
    assert updated.sw_version == HEARTBEAT["Version"]
    assert str(updated.configuration_url) == "http://198.51.100.51/"
    assert updated.connections == {mac}
    assert updated.manufacturer == "Phicomm (qlwz/esp_dc1)"
    assert updated.model == "DC1 Smart Power Strip"
    assert hass.states.get(f"sensor.{UID}_rssi").state == "-67"
    assert hass.states.get(f"sensor.{UID}_ip").state == "198.51.100.51"

    # HA 2026.12.2 keeps each owning integration's device entry.
    assert {device.id for device in registry.async_get_devices(connections={mac})} == {
        unifi_device.id,
        updated.id,
    }
    for source, other in ((updated, unifi_device), (unifi_device, updated)):
        await websocket.send_json_auto_id(
            {
                "type": "config/device_registry/list_linked_devices",
                "device_id": source.id,
            }
        )
        answer = await websocket.receive_json()
        assert answer["success"]
        assert answer["result"]["linked_devices"] == [other.id]
    await receive(
        hass,
        "tele/HEARTBEAT",
        HEARTBEAT | {"UID": "dc1_unrelated", "ip": "198.51.100.8"},
    )
    await receive(
        hass,
        "tele/HEARTBEAT",
        HEARTBEAT
        | {
            "Version": "bad/version",
            "ip": "198.51.100.51/../../",
            "mac": "01:11:22:33:44:51",
            "RSSI": "nan",
        },
    )
    assert registry.async_get(device.id) == updated
    assert hass.states.get(f"sensor.{UID}_rssi").state == "-67"
    await receive(
        hass,
        "tele/HEARTBEAT",
        HEARTBEAT
        | {
            "mac": "02:11:22:33:44:52",
            "ip": "198.51.100.52",
            "RSSI": "-90",
        },
    )
    assert registry.async_get(device.id) == updated
    assert hass.states.get(f"sensor.{UID}_rssi").state == "-67"

    result = await hass.config_entries.flow.async_init(
        DOMAIN,
        context={"source": SOURCE_USER},
        data={"uid": "dc1_other", "mac": mac[1]},
    )
    assert result["errors"] == {"mac": "mac_in_use"}
