"""Starting, stopping, devices and the clock."""

from datetime import timedelta
from http import HTTPStatus
import json
from pathlib import Path
import re

from homeassistant.components.frontend import DATA_PANELS
from homeassistant.config_entries import ConfigEntryState
from homeassistant.helpers import (
    area_registry as ar,
    device_registry as dr,
    entity_registry as er,
)
from homeassistant.util import dt as dt_util
from pytest_homeassistant_custom_component.common import (
    MockConfigEntry,
    async_fire_time_changed,
)
from pytest_homeassistant_custom_component.components.diagnostics import (
    get_diagnostics_for_config_entry,
)

from custom_components.dustbunny.const import DOMAIN
from custom_components.dustbunny.household import Actor
from custom_components.dustbunny.panel import FRONTEND

from .conftest import task_id


def devices(hass, entry):
    registry = dr.async_get(hass)
    found = dr.async_entries_for_config_entry(registry, entry.entry_id)
    return {device.name: device for device in found}


def adult(coordinator):
    return coordinator.household.actor_for_user("u-anna")


async def test_unload_and_reload(hass, entry, storage):
    assert DOMAIN in hass.data[DATA_PANELS]
    entry.runtime_data.async_act(
        adult(entry.runtime_data),
        "task.done",
        {"id": task_id(entry.runtime_data, "Hoover")},
    )
    assert await hass.config_entries.async_unload(entry.entry_id)
    assert entry.state is ConfigEntryState.NOT_LOADED
    assert DOMAIN not in hass.data[DATA_PANELS]
    assert len(storage[DOMAIN]["data"]["completions"]) == 1, "saved when stopping"
    assert hass.states.get("sensor.our_place_cleanliness").state == "unavailable"

    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    assert DOMAIN in hass.data[DATA_PANELS]
    assert len(entry.runtime_data.household.data.completions) == 1


async def test_remove_deletes_the_data(hass, entry, storage):
    assert DOMAIN in storage
    await hass.config_entries.async_remove(entry.entry_id)
    await hass.async_block_till_done()
    assert DOMAIN not in storage
    assert not devices(hass, entry)


async def test_storage_gone(hass, hass_storage):
    """After a partial restore there is an entry, but no data."""
    entry = MockConfigEntry(domain=DOMAIN, title="Thuis")
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    assert [view.home.name for view in entry.runtime_data.data.values()] == ["Thuis"]


async def test_changes_are_saved(hass, entry, storage, freezer):
    coordinator = entry.runtime_data
    coordinator.async_act(
        adult(coordinator), "task.done", {"id": task_id(coordinator, "Hoover")}
    )
    freezer.tick(timedelta(seconds=10))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert len(storage[DOMAIN]["data"]["completions"]) == 1


async def test_devices_follow_the_household(hass, entry):
    coordinator = entry.runtime_data
    found = devices(hass, entry)
    assert set(found) == {"Our place", "Kitchen", "Attic", "Anna", "Sam"}
    home = found["Our place"]
    assert all(d.via_device_id == home.id for d in found.values() if d is not home)

    area = ar.async_get(hass).async_create("Bathroom")
    anna = adult(coordinator)
    room = {"name": "Bathroom", "tasks": [{"name": "Mop", "effort": 1, "every": 7}]}
    coordinator.async_act(anna, "rooms.add", room)
    await hass.async_block_till_done()
    assert devices(hass, entry)["Bathroom"].area_id == area.id
    # Home Assistant puts the area in front, also if the device has the same name.
    assert hass.states.get("sensor.bathroom_bathroom_cleanliness")

    kitchen = next(
        r.id for r in coordinator.household.data.rooms.values() if r.name == "Kitchen"
    )
    coordinator.async_act(anna, "room.update", {"id": kitchen, "name": "Cookery"})
    coordinator.async_act(anna, "member.remove", {"personId": 3})
    await hass.async_block_till_done()
    found = devices(hass, entry)
    assert set(found) == {"Our place", "Cookery", "Attic", "Bathroom", "Anna"}
    entities = er.async_entries_for_config_entry(er.async_get(hass), entry.entry_id)
    assert not [e for e in entities if e.unique_id.startswith("person_1_3_")]

    # Someone with the same id who comes back gets new entities.
    coordinator.async_act(anna, "room.delete", {"id": kitchen})
    await hass.async_block_till_done()
    assert "Cookery" not in devices(hass, entry)


async def test_second_home(hass, entry):
    coordinator = entry.runtime_data
    made = coordinator.async_act(adult(coordinator), "home.create", {"name": "Cottage"})
    await hass.async_block_till_done()
    assert hass.states.get("switch.cottage_vacation_mode").state == "off"
    assert hass.states.get("sensor.cottage_cleanliness").state == "unknown"

    cottage = coordinator.household.actor_for_user("u-anna", made["homeId"])
    coordinator.async_act(cottage, "home.delete")
    await hass.async_block_till_done()
    assert hass.states.get("switch.cottage_vacation_mode") is None
    assert "Cottage" not in devices(hass, entry)


async def test_a_new_day(hass, entry, freezer):
    coordinator = entry.runtime_data
    anna = adult(coordinator)
    for row in coordinator.data[1].open_today:
        if row.person_id == 2:
            coordinator.async_act(anna, "task.done", {"id": row.task_id})
    await hass.async_block_till_done()
    today = coordinator.data[1].today
    freezer.move_to("2026-12-22 00:00:00+01:00")
    async_fire_time_changed(hass, dt_util.utcnow())
    await hass.async_block_till_done()
    assert coordinator.data[1].today == today + 1
    assert [
        coordinator.data[1].tasks[r.task_id].task.name
        for r in coordinator.data[1].open_today
        if r.person_id == 2
    ] == ["Dishes"]


async def test_app_files_are_served(hass, entry, hass_client_no_auth):
    panel = hass.data[DATA_PANELS][DOMAIN]
    url = panel.config["_panel_custom"]["module_url"]
    client = await hass_client_no_auth()
    response = await client.get(url)
    assert response.status == HTTPStatus.OK
    assert "javascript" in response.headers["content-type"]
    assert (await client.get(url.replace("panel.js", "../manifest.json"))).status == (
        HTTPStatus.NOT_FOUND
    )


async def test_diagnostics_hold_nothing_personal(hass, entry, hass_client):
    coordinator = entry.runtime_data
    coordinator.household.data.people[2].pin_hash = "salt:secret"
    coordinator.household.data.profiles["device-token"] = 3
    coordinator.async_act(
        adult(coordinator), "task.done", {"id": task_id(coordinator, "Hoover")}
    )
    result = await get_diagnostics_for_config_entry(hass, hass_client, entry)
    assert result["completions"]["count"] == 1
    assert result["homes"]["1"]["planned"] > 0
    text = str(result)
    for secret in (
        "Anna",
        "Sam",
        "Our place",
        "Kitchen",
        "Hoover",
        "u-anna",
        "secret",
        "device-token",
    ):
        assert secret not in text, secret


def test_automations_act_as_an_adult(coordinator):
    actor = coordinator.actor_for(None, 1)
    assert actor == Actor(coordinator.household.data.homes[1], None, True)


def test_app_files_find_each_other():
    """Every import in the app leads to a file that exports those names."""
    checked = 0
    for source in FRONTEND.rglob("*.js"):
        if source.parent.name == "vendor":
            continue
        text = source.read_text(encoding="utf-8")
        for names, path in re.findall(
            r"^import \{([^}]+)\} from '([^']+)'", text, re.M
        ):
            target = (source.parent / path).resolve()
            assert target.is_file(), f"{source.name}: {path}"
            if target.parent.name != "vendor":
                code = target.read_text(encoding="utf-8")
                for name in names.split(","):
                    wanted = name.split(" as ")[0].strip()
                    pattern = rf"^export ((async )?(const|function) |{{.*\b){wanted}\b"
                    assert re.search(pattern, code, re.M), f"{source.name}: {name}"
            checked += 1
    assert checked > 30


async def test_a_room_made_from_an_area(hass, entry, coordinator):
    """The device goes to that area, also if the room has another name."""
    area = ar.async_get(hass).async_create("Bijkeuken")
    anna = coordinator.household.actor_for_user("u-anna")
    rooms = [
        {"name": "Washok", "areaId": area.id},
        {"name": "Shed", "areaId": "gone"},
        {"name": "Porch", "areaId": 5},
    ]
    coordinator.async_act(anna, "rooms.add", {"rooms": rooms})
    await hass.async_block_till_done()
    found = devices(hass, entry)
    assert found["Washok"].area_id == area.id
    assert found["Shed"].area_id is None
    made = {r.name: r for r in coordinator.household.data.rooms.values()}
    assert made["Washok"].area_id == area.id
    assert made["Porch"].area_id is None
    assert made["Attic"].area_id is None, "saved before rooms had an area"


def test_every_message_has_words():
    """Each notice in the code has a title and a body, in both languages."""
    folder = Path(__file__).parent.parent / "custom_components/dustbunny"
    code = (folder / "household.py").read_text(encoding="utf-8")
    keys = set(re.findall(r'key="(\w+)"', code)) | {"today"}
    assert len(keys) >= 6
    for language in ("en", "nl"):
        path = folder / f"translations/{language}.json"
        texts = json.loads(path.read_text(encoding="utf-8"))["common"]
        wanted = {f"notice_{key}_{part}" for key in keys for part in ("title", "body")}
        assert wanted == {key for key in texts if key.startswith("notice_")}
