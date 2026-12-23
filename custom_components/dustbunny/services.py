"""Actions for use in automations and scripts."""

from __future__ import annotations

from homeassistant.components.switch import DOMAIN as SWITCH_DOMAIN
from homeassistant.core import HomeAssistant, ServiceCall, callback
from homeassistant.helpers import config_validation as cv, service
import probatio

from . import logic
from .const import DOMAIN
from .coordinator import DustbunnyConfigEntry, DustbunnyCoordinator
from .errors import ChoreError, Reason
from .household import Household

SERVICE_COMPLETE_TASK = "complete_task"
SERVICE_START_VACATION = "start_vacation"

ATTR_TASK = "task"
ATTR_ROOM = "room"
ATTR_PERSON = "person"
ATTR_DATE = "date"
ATTR_START = "start"
ATTR_END = "end"


@callback
def get_coordinator(hass: HomeAssistant) -> DustbunnyCoordinator:
    """Return the household, or explain that it isn't there."""
    entries: list[DustbunnyConfigEntry] = hass.config_entries.async_loaded_entries(
        DOMAIN
    )
    if not entries:
        raise ChoreError("not_loaded", Reason.NOT_FOUND)
    return entries[0].runtime_data


def _find_person(
    hass: HomeAssistant, household: Household, home_id: int, wanted: str
) -> int:
    """Find someone by their person entity, or by their name in Dustbunny."""
    state = hass.states.get(wanted) if wanted.startswith("person.") else None
    user_id = state.attributes.get("user_id") if state else None
    for member in household.members_of(home_id):
        person = household.data.people[member.person_id]
        if user_id and person.user_id == user_id:
            return person.id
        if person.name.casefold() == wanted.strip().casefold():
            return person.id
    raise ChoreError("person_not_found", Reason.NOT_FOUND, person=wanted)


@callback
def async_setup_services(hass: HomeAssistant) -> None:
    """Register the actions."""

    async def complete_task(call: ServiceCall) -> None:
        """Mark a task as done."""
        coordinator = get_coordinator(call.hass)
        household = coordinator.household
        homes = list(household.data.homes)
        if call.context.user_id and (
            person := household.person_of_user(call.context.user_id)
        ):
            homes = [home.id for home in household.homes_of(person.id)]
        task, room = household.find_task(
            homes, call.data[ATTR_TASK], call.data.get(ATTR_ROOM)
        )
        actor = coordinator.actor_for(call.context, room.home_id)
        args = {"id": task.id}
        if wanted := call.data.get(ATTR_PERSON):
            args["personId"] = _find_person(call.hass, household, room.home_id, wanted)
        if day := call.data.get(ATTR_DATE):
            args["day"] = logic.day_of(day)
        try:
            coordinator.async_act(actor, "task.done", args)
        except ChoreError as err:
            # A robot vacuum that goes round twice must not stop an automation.
            if err.translation_key != "already_done":
                raise

    hass.services.async_register(
        DOMAIN,
        SERVICE_COMPLETE_TASK,
        complete_task,
        schema=probatio.Schema(
            {
                probatio.Required(ATTR_TASK): cv.string,
                probatio.Optional(ATTR_ROOM): cv.string,
                probatio.Optional(ATTR_PERSON): cv.string,
                probatio.Optional(ATTR_DATE): cv.date,
            }
        ),
    )
    service.async_register_platform_entity_service(
        hass,
        DOMAIN,
        SERVICE_START_VACATION,
        entity_domain=SWITCH_DOMAIN,
        schema={
            probatio.Optional(ATTR_START): cv.date,
            probatio.Optional(ATTR_END): cv.date,
        },
        func="async_start_vacation",
    )
