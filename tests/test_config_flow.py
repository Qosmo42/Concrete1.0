"""Setting up from the interface."""

from unittest.mock import patch

from homeassistant.config_entries import SOURCE_USER
from homeassistant.data_entry_flow import FlowResultType
import pytest
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.dustbunny.const import DOMAIN


@pytest.fixture(autouse=True)
def setup_entry():
    with patch(
        "custom_components.dustbunny.async_setup_entry", return_value=True
    ) as mock:
        yield mock


async def step(hass, result, data):
    return await hass.config_entries.flow.async_configure(result["flow_id"], data)


async def test_new_home(hass, hass_storage, setup_entry):
    hass.config.location_name = "Thuis"
    hass.states.async_set(
        "person.anna", "home", {"user_id": "u-anna", "friendly_name": "Anna"}
    )
    hass.states.async_set("person.baby", "home", {"friendly_name": "Baby"})
    form = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": SOURCE_USER}
    )
    assert form["step_id"] == "user"
    assert form["type"] is FlowResultType.FORM
    assert form["errors"] == {}
    suggested = {
        str(key): key.description["suggested_value"]
        for key in form["data_schema"].schema
    }
    assert suggested == {"name": "Thuis", "people": ["person.anna"]}

    form = await step(hass, form, {"name": " ", "people": ["person.anna"]})
    assert form["errors"] == {"name": "invalid_name"}

    people = ["person.anna", "person.baby"]
    result = await step(hass, form, {"name": "Thuis", "people": people})
    await hass.async_block_till_done()
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert result["title"] == "Thuis"
    assert result["data"] == {}
    data = hass_storage[DOMAIN]["data"]
    assert [(p["name"], p["user_id"]) for p in data["people"]] == [
        ("Anna", "u-anna"),
        ("Baby", None),
    ]
    assert [m["role"] for m in data["members"]] == ["adult", "adult"]
    assert len(setup_entry.mock_calls) == 1


async def test_only_one_household(hass):
    MockConfigEntry(domain=DOMAIN).add_to_hass(hass)
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": SOURCE_USER}
    )
    assert result["type"] is FlowResultType.ABORT
    assert result["reason"] == "single_instance_allowed"
