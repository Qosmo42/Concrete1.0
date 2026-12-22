"""Synthetic DC1 fixtures and MQTT helpers."""

import json

from pytest_homeassistant.common import MockConfigEntry, async_fire_mqtt_message

DOMAIN = "phicomm_dc1_mqtt"
UID = "fixture_strip_a"
ENERGY = {
    "starttime": "2040-04-05 06:07:08",
    "total": "42.625",
    "yesterday": "0.272",
    "today": "0.314",
    "voltage": "237.4",
    "current": "0.417",
    "power": "37.0",
    "apparent_power": "98.9",
    "reactive_power": "91.8",
    "factor": "0.37",
}
HEARTBEAT = {
    "UID": UID,
    "SSID": "Example Test Network",
    "RSSI": "-67",
    "Version": "2099.01.01.test1",
    "ip": "198.51.100.51",
    "mac": "02-11-22-33-44-51",
    "freeMem": 49152,
    "uptime": 86424,
}
SENSORS = {
    "voltage": "voltage",
    "current": "current",
    "power": "power",
    "total_energy": "total",
    "today_energy": "today",
    "yesterday_energy": "yesterday",
    "power_factor": "factor",
    "apparent_power": "apparent_power",
    "reactive_power": "reactive_power",
    "start_time": "starttime",
}


def add_entry(
    hass, uid=UID, *, name="Test strip A", prefix="dc1", options=None, **extra
):
    entry = MockConfigEntry(
        domain=DOMAIN,
        title=name,
        unique_id=uid.lower(),
        options=options or {},
        data={"uid": uid, "name": name, "topic_prefix": prefix, **extra},
    )
    entry.add_to_hass(hass)
    return entry


async def setup(hass, entry):
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()


async def receive(hass, relative_topic, payload, *, base=f"dc1/{UID}", retain=False):
    topic = f"{base}/{relative_topic}" if base else relative_topic
    if not isinstance(payload, str):
        payload = json.dumps(payload)
    async_fire_mqtt_message(hass, topic, payload, retain=retain)
    await hass.async_block_till_done()


def reports(mock, base=f"dc1/{UID}"):
    calls = [
        call
        for call in mock.async_publish.call_args_list
        if call.args[0] == f"{base}/cmnd/report"
    ]
    for call in calls:
        assert call.args == (f"{base}/cmnd/report", "", 0, False)
    return len(calls)
