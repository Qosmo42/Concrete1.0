"""A household inside a Home Assistant that only exists for the test."""

from __future__ import annotations

from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.setup import async_setup_component
import pytest
from pytest_homeassistant_custom_component.common import MockConfigEntry, MockUser

from custom_components.dustbunny.const import DOMAIN
from custom_components.dustbunny.coordinator import DustbunnyCoordinator

MONDAY = "2026-12-21 09:00:00+01:00"
CHORES = [
    {"name": "Hoover", "effort": 2, "every": 7},
    {"name": "Dust", "effort": 1, "every": 7},
    {"name": "Dishes", "effort": 1, "every": 1},
]


@pytest.fixture(autouse=True)
def _custom_integrations(enable_custom_integrations: None) -> None:
    """Let Home Assistant find the integration."""


def stored(**changes: Any) -> dict[str, Any]:
    """Return a home with an adult, a child, two rooms and nothing done yet."""
    people = [
        {
            "id": 2,
            "name": "Anna",
            "emoji": "🦊",
            "color": "#e2725b",
            "user_id": "u-anna",
        },
        {"id": 3, "name": "Sam", "emoji": "🐸", "color": "#5fa04e", "user_id": "u-sam"},
    ]
    members = [
        {"home_id": 1, "person_id": 2, "role": "adult", "capacity": [9] * 7},
        {
            "home_id": 1,
            "person_id": 3,
            "role": "child",
            "capacity": [2] * 7,
            "needs_approval": True,
        },
    ]
    tasks = [
        {"id": 6 + i, "room_id": 4, "base_day": 20000, "allowed": [2], **chore}
        for i, chore in enumerate(CHORES)
    ]
    tasks.append(
        {
            "id": 9,
            "room_id": 5,
            "name": "Dust",
            "effort": 1,
            "every": 7,
            "base_day": 20000,
            "allowed": [3],
        }
    )
    return {
        "next_id": 10,
        "people": people,
        "homes": [{"id": 1, "name": "Our place", "emoji": "🏠"}],
        "members": members,
        "rooms": [
            {"id": 4, "home_id": 1, "name": "Kitchen", "emoji": "🍳"},
            {"id": 5, "home_id": 1, "name": "Attic", "emoji": "📦"},
        ],
        "tasks": tasks,
        **changes,
    }


@pytest.fixture
def storage(hass_storage: dict[str, Any]) -> dict[str, Any]:
    """Return what is in storage before Home Assistant starts."""
    hass_storage[DOMAIN] = {"version": 1, "key": DOMAIN, "data": stored()}
    return hass_storage


@pytest.fixture
async def entry(
    hass: HomeAssistant, storage: dict[str, Any], freezer: Any
) -> MockConfigEntry:
    """Set up the integration on a Monday morning."""
    await hass.config.async_set_time_zone("Europe/Amsterdam")
    freezer.move_to(MONDAY)
    for name in ("anna", "sam"):
        user = MockUser(id=f"u-{name}", name=name.title(), is_owner=False)
        user.mock_policy({"entities": True})
        user.add_to_hass(hass)
        hass.states.async_set(
            f"person.{name}",
            "home",
            {"user_id": f"u-{name}", "friendly_name": name.title()},
        )
    assert await async_setup_component(hass, "http", {})
    entry = MockConfigEntry(domain=DOMAIN, title="Our place")
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    return entry


@pytest.fixture
def coordinator(entry: MockConfigEntry) -> DustbunnyCoordinator:
    """Return the running household."""
    return entry.runtime_data


def task_id(coordinator: DustbunnyCoordinator, name: str, room: str = "Kitchen") -> int:
    """Return the id of a task."""
    data = coordinator.household.data
    return next(
        t.id
        for t in data.tasks.values()
        if t.name == name and data.rooms[t.room_id].name == room
    )
