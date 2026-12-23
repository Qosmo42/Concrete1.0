"""Sensors, lists, calendar, switch, events and actions."""

from homeassistant.core import Context
from homeassistant.exceptions import ServiceValidationError
import pytest
from pytest_homeassistant_custom_component.common import MockUser

from .conftest import task_id

ANNA = Context(user_id="u-anna")
SAM = Context(user_id="u-sam")


def state(hass, entity_id):
    return hass.states.get(entity_id).state


async def items(hass, entity_id):
    result = await hass.services.async_call(
        "todo",
        "get_items",
        {"entity_id": entity_id, "status": ["needs_action", "completed"]},
        blocking=True,
        return_response=True,
    )
    return {item["summary"]: item for item in result[entity_id]["items"]}


async def tick(hass, entity_id, item, status, context=ANNA, **more):
    await hass.services.async_call(
        "todo",
        "update_item",
        {"entity_id": entity_id, "item": item, "status": status, **more},
        blocking=True,
        context=context,
    )


async def test_sensors(hass, entry, coordinator):
    assert state(hass, "sensor.our_place_cleanliness") == "0"
    assert state(hass, "sensor.our_place_chores_left_today") == "4"
    assert state(hass, "sensor.our_place_chores_due") == "4"
    assert state(hass, "sensor.kitchen_chores_due") == "3"
    assert state(hass, "sensor.anna_points_this_week") == "0"

    anna = coordinator.household.actor_for_user("u-anna")
    coordinator.async_act(anna, "task.done", {"id": task_id(coordinator, "Hoover")})
    await hass.async_block_till_done()
    assert state(hass, "sensor.our_place_chores_left_today") == "3"
    assert state(hass, "sensor.kitchen_cleanliness") == "50"
    assert state(hass, "sensor.anna_points_this_week") == "2"
    assert state(hass, "sensor.anna_streak") == "1"
    unit = hass.states.get("sensor.anna_streak").attributes["unit_of_measurement"]
    assert unit == "days"


async def test_list(hass, entry, coordinator):
    entity_id = "todo.anna_chores_today"
    assert state(hass, entity_id) == "3"
    chores = await items(hass, entity_id)
    assert set(chores) == {"Hoover", "Dust", "Dishes"}
    assert chores["Hoover"]["due"] == "2026-12-21"
    assert chores["Hoover"]["description"] == "Kitchen"

    await tick(hass, entity_id, "Hoover", "completed")
    await hass.async_block_till_done()
    assert state(hass, entity_id) == "2"
    assert (await items(hass, entity_id))["Hoover"]["status"] == "completed"
    # Ticking it twice changes nothing.
    await tick(hass, entity_id, "Hoover", "completed")
    assert len(coordinator.household.data.completions) == 1

    await tick(hass, entity_id, "Hoover", "needs_action")
    await hass.async_block_till_done()
    assert state(hass, entity_id) == "3"
    assert not coordinator.household.data.completions

    with pytest.raises(ServiceValidationError) as err:
        await tick(hass, entity_id, "Hoover", "completed", rename="Vacuum")
    assert err.value.translation_key == "todo_fixed"


async def test_who_may_tick(hass, entry, coordinator):
    """An account counts as its person. Without one, the owner of the list did it."""
    with pytest.raises(ServiceValidationError) as err:
        await tick(hass, "todo.anna_chores_today", "Hoover", "completed", SAM)
    assert err.value.translation_key == "adult_only"

    # Sam's own list: still waits for approval, also from a shared tablet.
    user = MockUser(id="u-tablet", is_owner=False)
    user.mock_policy({"entities": True})
    user.add_to_hass(hass)
    tablet = Context(user_id="u-tablet")
    await tick(hass, "todo.sam_chores_today", "Dust", "completed", tablet)
    await hass.async_block_till_done()
    done = next(iter(coordinator.household.data.completions.values()))
    assert (done.person_id, done.pending) == (3, True)
    assert state(hass, "sensor.our_place_chores_to_approve") == "1"


async def test_calendar(hass, entry, coordinator):
    anna = coordinator.household.actor_for_user("u-anna")
    today = coordinator.data[1].today
    args = {"id": task_id(coordinator, "Hoover"), "from": today, "day": today + 1}
    coordinator.async_act(anna, "plan.set", {**args, "time": "19:30"})
    await hass.async_block_till_done()

    async def events(start, end):
        entity_id = "calendar.our_place_cleaning_schedule"
        result = await hass.services.async_call(
            "calendar",
            "get_events",
            {"entity_id": entity_id, "start_date_time": start, "end_date_time": end},
            blocking=True,
            return_response=True,
        )
        return {event["summary"]: event for event in result[entity_id]["events"]}

    found = await events("2026-12-22 19:00:00", "2026-12-22 20:00:00")
    assert found["Hoover (Anna)"]["start"] == "2026-12-22T19:30:00+01:00"
    assert found["Hoover (Anna)"]["end"] == "2026-12-22T20:00:00+01:00"
    assert found["Hoover (Anna)"]["location"] == "Kitchen"
    assert found["Dishes (Anna)"]["start"] == "2026-12-22"
    assert "Hoover (Anna)" not in await events(
        "2026-12-22 10:00:00", "2026-12-22 11:00:00"
    )
    assert state(hass, "calendar.our_place_cleaning_schedule") == "on"
    assert await events("2027-12-20 00:00:00", "2027-12-22 00:00:00")
    assert not await events("2027-12-22 00:00:00", "2027-12-24 00:00:00")


async def test_vacation(hass, entry, coordinator):
    switch = {"entity_id": "switch.our_place_vacation_mode"}
    call = hass.services.async_call
    with pytest.raises(ServiceValidationError) as err:
        await call("switch", "turn_on", switch, blocking=True, context=SAM)
    assert err.value.translation_key == "adult_only"

    await call("switch", "turn_on", switch, blocking=True)
    await hass.async_block_till_done()
    assert state(hass, switch["entity_id"]) == "on"
    assert state(hass, "sensor.our_place_chores_left_today") == "0"
    await call("switch", "turn_off", switch, blocking=True)
    await hass.async_block_till_done()
    assert state(hass, switch["entity_id"]) == "off"
    assert state(hass, "sensor.our_place_chores_left_today") == "4"

    dates = {"start": "2026-12-28", "end": "2027-01-04"}
    await call("dustbunny", "start_vacation", {**switch, **dates}, blocking=True)
    await hass.async_block_till_done()
    assert state(hass, switch["entity_id"]) == "off", "it hasn't started yet"
    vacation = coordinator.data[1].vacation
    assert vacation.end - vacation.start == 7
    with pytest.raises(ServiceValidationError):
        await call(
            "dustbunny",
            "start_vacation",
            {**switch, "end": "2026-01-01"},
            blocking=True,
        )


async def test_complete_task(hass, entry, coordinator):
    events = []
    hass.bus.async_listen("state_changed", events.append)

    async def complete(context=None, **data):
        await hass.services.async_call(
            "dustbunny", "complete_task", data, blocking=True, context=context
        )
        await hass.async_block_till_done()
        return list(coordinator.household.data.completions.values())[-1]

    # A robot vacuum: cleaned, but nobody gets the points.
    done = await complete(task="hoover")
    assert done.person_id is None
    event = hass.states.get("event.our_place_chore")
    assert event.attributes["event_type"] == "completed"
    assert event.attributes["task"] == "Hoover"
    assert event.attributes["person"] is None

    # Somebody pressing a button, for themselves or for someone else.
    assert (await complete(ANNA, task="Dishes")).person_id == 2
    done = await complete(task="Dust", room="Kitchen", person="person.anna")
    assert done.person_id == 2
    done = await complete(task="Dust", room="Attic", person="sam", date="2026-12-20")
    assert (done.person_id, done.pending) == (3, True)
    assert hass.states.get("event.our_place_chore").attributes["event_type"] == (
        "needs_approval"
    )

    # The robot goes round again: fine, but it counts once.
    count = len(coordinator.household.data.completions)
    await complete(task="Hoover")
    assert len(coordinator.household.data.completions) == count

    for data, key in (
        ({"task": "Dust"}, "task_ambiguous"),
        ({"task": "Fly"}, "task_not_found"),
        ({"task": "Hoover", "person": "Nobody"}, "person_not_found"),
    ):
        with pytest.raises(ServiceValidationError) as err:
            await complete(**data)
        assert err.value.translation_key == key
    with pytest.raises(ServiceValidationError) as err:
        await complete(SAM, task="Hoover", date="2026-12-19")
    assert err.value.translation_key == "not_your_chore"


async def test_actions_without_a_household(hass, entry):
    await hass.config_entries.async_unload(entry.entry_id)
    with pytest.raises(ServiceValidationError) as err:
        await hass.services.async_call(
            "dustbunny", "complete_task", {"task": "Hoover"}, blocking=True
        )
    assert err.value.translation_key == "not_loaded"
