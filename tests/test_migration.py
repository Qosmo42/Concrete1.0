"""Registry migration, existing MQTT YAML ownership and Recorder continuity."""

from datetime import timedelta

import pytest
from homeassistant.components.recorder import statistics
from homeassistant.components.recorder.models import StatisticMeanType
from homeassistant.config_entries import ConfigEntryState
from homeassistant.helpers import area_registry as ar
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers import label_registry as lr
from homeassistant.helpers.entity import entity_sources
from homeassistant.util import dt as dt_util
from pytest_homeassistant.common import MockConfigEntry
from pytest_homeassistant.components.recorder.common import (
    async_wait_recording_done,
    do_adhoc_statistics,
    get_start_time,
    statistics_during_period,
)

from .helpers import DOMAIN, ENERGY, SENSORS, UID, add_entry, receive, reports, setup

SECOND = "fixture_strip_b"


def legacy_specs(uid):
    return [
        ("switch", f"{uid}_switch_{channel}", f"{uid}_sw_{channel:02d}")
        for channel in range(1, 5)
    ] + [
        ("sensor", f"{uid}_{suffix}", f"{uid}_sensor_{field}")
        for suffix, field in SENSORS.items()
    ]


@pytest.fixture
def legacy_yaml():
    return False


@pytest.fixture
def hass_config(legacy_yaml):
    """Set up 28 real YAML entities under HA's native MQTT ConfigEntry."""
    if not legacy_yaml:
        return {}
    switches, sensors = [], []
    for uid in (UID, SECOND):
        for domain, object_id, unique_id in legacy_specs(uid):
            assert domain in {"switch", "sensor"}
            item = {
                "name": object_id,
                "default_entity_id": f"{domain}.{object_id}",
                "unique_id": unique_id,
                "state_topic": f"dc1/{uid}/legacy/{object_id}",
            }
            if domain == "switch":
                item["command_topic"] = f"dc1/{uid}/cmnd/power{object_id[-1]}"
                switches.append(item)
            else:
                if unique_id.endswith(("_total", "_today")):
                    item.update(
                        unit_of_measurement="kWh",
                        device_class="energy",
                        state_class="total_increasing",
                    )
                sensors.append(item)
    return {"mqtt": [{"switch": switches}, {"sensor": sensors}]}


@pytest.mark.parametrize("legacy_yaml", [True])
async def test_yaml_migration_restores_kwh_and_recorder(
    recorder_mock, hass, mqtt_mock, wait_reports, hass_config, caplog
):
    registry = er.async_get(hass)
    area = ar.async_get(hass).async_get_or_create("测试区")
    label = lr.async_get(hass).async_create(name="合成标签")
    mqtt_entry = next(iter(hass.config_entries.async_entries("mqtt")))
    entity_ids = {
        f"{domain}.{object_id}"
        for uid in (UID, SECOND)
        for domain, object_id, _ in legacy_specs(uid)
    }
    switch_id = f"switch.{UID}_switch_3"
    total_id = f"sensor.{UID}_total_energy"
    assert len(entity_ids) == 28
    assert entity_ids <= entity_sources(hass).keys()
    for entity_id in entity_ids:
        assert registry.async_get(entity_id).config_entry_id == mqtt_entry.entry_id
        registry.async_update_entity(
            entity_id,
            name=f"自定 {entity_id}",
            area_id=area.id,
            icon="mdi:star",
            aliases={f"别名 {entity_id}"},
            labels={label.label_id},
        )
    # Exercise the old unique ID lookup when a user renamed an entity.
    renamed_from = f"sensor.{SECOND}_voltage"
    renamed_to = "sensor.my_legacy_voltage"
    registry.async_update_entity(renamed_from, new_entity_id=renamed_to)
    entity_ids.remove(renamed_from)
    entity_ids.add(renamed_to)
    # Exercise the canonical ID lookup when older YAML used an alternate UID.
    alias_id = f"sensor.{SECOND}_current"
    registry.async_update_entity(alias_id, new_unique_id=f"{SECOND}_old_current")
    await hass.async_block_till_done()
    old = {entity_id: registry.async_get(entity_id) for entity_id in entity_ids}

    await receive(hass, f"legacy/{UID}_total_energy", "42.625")
    await receive(hass, f"legacy/{UID}_today_energy", "0.314")
    assert hass.states.get(total_id).state == "42.625"

    start = dt_util.utcnow().replace(minute=0, second=0, microsecond=0) - timedelta(
        hours=2
    )
    statistics.async_import_statistics(
        hass,
        {
            "statistic_id": total_id,
            "source": "recorder",
            "name": "Synthetic legacy DC1",
            "unit_of_measurement": "kWh",
            "unit_class": "energy",
            "has_sum": True,
            "mean_type": StatisticMeanType.NONE,
        },
        [{"start": start, "state": 42.625, "sum": 10.0}],
    )
    await async_wait_recording_done(hass)
    before = statistics_during_period(
        hass,
        start,
        start + timedelta(hours=1),
        period="hour",
        statistic_ids={total_id},
    )
    assert before[total_id][0]["sum"] == 10

    first = add_entry(hass, migrate_yaml=True)
    assert not await hass.config_entries.async_setup(first.entry_id)
    assert first.state is ConfigEntryState.SETUP_ERROR
    assert "still live" in caplog.text
    assert {entity_id: registry.async_get(entity_id) for entity_id in entity_ids} == old
    assert reports(mqtt_mock) == 0

    # Simulate removing the YAML and executing MQTT's real YAML reload service.
    hass_config.clear()
    await hass.services.async_call("mqtt", "reload", blocking=True)
    await hass.async_block_till_done()
    assert not entity_ids.intersection(entity_sources(hass))
    assert hass.states.get(total_id).attributes["restored"] is True
    assert all(registry.async_get(entity_id) is not None for entity_id in entity_ids)

    second = add_entry(hass, uid=SECOND, name="测试电源", migrate_yaml=True)
    assert await hass.config_entries.async_reload(first.entry_id)
    await setup(hass, second)
    await wait_reports(1)
    records = {
        record.entity_id: record
        for entry in (first, second)
        for record in er.async_entries_for_config_entry(registry, entry.entry_id)
    }
    assert set(records) == entity_ids | {
        f"sensor.{uid}_{key}"
        for uid in (UID, SECOND)
        for key in ("rssi", "ip", "uptime", "free_memory")
    }
    assert renamed_from not in registry.entities
    assert records[alias_id].unique_id == f"{SECOND}_sensor_current"
    for entity_id, previous in old.items():
        record = records[entity_id]
        assert record.platform == DOMAIN
        for key in ("id", "entity_id", "name", "area_id", "icon", "aliases", "labels"):
            assert getattr(record, key) == getattr(previous, key)
    assert switch_id in records

    await receive(
        hass, "tele/energy", ENERGY | {"total": "32.125", "today": "0.001"}, retain=True
    )
    assert reports(mqtt_mock) == 2
    await receive(hass, "tele/availability", "online", retain=True)
    assert hass.states.get(total_id).state == "42.625"
    assert hass.states.get(f"sensor.{UID}_today_energy").state == "0.314"
    sample_start = get_start_time(dt_util.utcnow())
    await receive(hass, "tele/energy", ENERGY | {"total": "42.875"})
    await async_wait_recording_done(hass)
    do_adhoc_statistics(hass, start=sample_start)
    await async_wait_recording_done(hass)
    latest = statistics_during_period(
        hass,
        sample_start,
        sample_start + timedelta(minutes=5),
        period="5minute",
        statistic_ids={total_id},
    )
    assert latest[total_id][-1]["state"] == pytest.approx(42.875)
    assert (
        statistics_during_period(
            hass,
            start,
            start + timedelta(hours=1),
            period="hour",
            statistic_ids={total_id},
        )
        == before
    )

    assert await hass.config_entries.async_reload(first.entry_id)
    await hass.async_block_till_done()
    assert registry.async_get(switch_id).id == old[switch_id].id
    assert len(er.async_entries_for_config_entry(registry, first.entry_id)) == 18


@pytest.mark.parametrize(
    "kind",
    [
        "other_platform",
        "other_entry",
        "mqtt_owned",
        "two_candidates",
        "live_state",
        "other_device",
    ],
)
async def test_conflicts_are_atomic(hass, mqtt_mock, kind, caplog):
    registry = er.async_get(hass)
    first = registry.async_get_or_create(
        "switch", "mqtt", f"{UID}_sw_01", suggested_object_id=f"{UID}_switch_1"
    )
    canonical = f"{UID}_switch_3"
    if kind == "two_candidates":
        registry.async_get_or_create(
            "switch", "mqtt", f"{UID}_sw_03", suggested_object_id="old_socket"
        )
        registry.async_get_or_create(
            "switch", "mqtt", f"{UID}_previous_outlet", suggested_object_id=canonical
        )
    elif kind in {"other_entry", "mqtt_owned"}:
        owner = next(iter(hass.config_entries.async_entries("mqtt")))
        if kind == "other_entry":
            owner = MockConfigEntry(domain="unifi")
            owner.add_to_hass(hass)
        registry.async_get_or_create(
            "switch",
            "mqtt",
            f"{UID}_sw_03",
            suggested_object_id=canonical,
            config_entry=owner,
        )
    elif kind == "live_state":
        hass.states.async_set(f"switch.{canonical}", "off")
    else:
        platform = "template" if kind == "other_platform" else "mqtt"
        registry.async_get_or_create(
            "switch", platform, "dc1_other_sw_03", suggested_object_id=canonical
        )

    entry = add_entry(hass)
    assert not await hass.config_entries.async_setup(entry.entry_id)
    assert "DC1 entity migration blocked" in caplog.text
    assert registry.async_get(first.entity_id) == first
    assert not er.async_entries_for_config_entry(registry, entry.entry_id)
    assert reports(mqtt_mock) == 0


async def test_true_mqtt_orphan(hass, mqtt_mock):
    registry = er.async_get(hass)
    entity_id = f"switch.{UID}_switch_3"
    old = registry.async_get_or_create(
        "switch",
        "mqtt",
        f"{UID}_sw_03",
        suggested_object_id=f"{UID}_switch_3",
    )
    assert old.config_entry_id is None
    entry = add_entry(hass)
    await setup(hass, entry)
    assert registry.async_get(entity_id).id == old.id
    assert registry.async_get(entity_id).platform == DOMAIN


@pytest.mark.parametrize("legacy_yaml", [True])
async def test_pending_yaml_blocks_migration(hass, mqtt_mock, hass_config, caplog):
    registry = er.async_get(hass)
    entity_id = f"switch.{UID}_switch_3"
    old = registry.async_get(entity_id)

    # Unload the YAML entities, then simulate reverting the file without reloading it.
    configured = hass_config.pop("mqtt")
    await hass.services.async_call("mqtt", "reload", blocking=True)
    await hass.async_block_till_done()
    assert entity_id not in entity_sources(hass)
    hass_config["mqtt"] = configured

    entry = add_entry(hass, migrate_yaml=True)
    assert not await hass.config_entries.async_setup(entry.entry_id)
    assert "Still configured in MQTT YAML" in caplog.text
    assert registry.async_get(entity_id).id == old.id
    assert registry.async_get(entity_id).platform == "mqtt"
    assert reports(mqtt_mock) == 0
