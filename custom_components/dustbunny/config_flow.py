"""Setting up Dustbunny from the Home Assistant interface."""

from __future__ import annotations

from typing import Any

from homeassistant.components.person import DOMAIN as PERSON_DOMAIN
from homeassistant.config_entries import ConfigFlow, ConfigFlowResult
from homeassistant.const import CONF_NAME
from homeassistant.helpers.selector import (
    EntitySelector,
    EntitySelectorConfig,
    TextSelector,
)
from homeassistant.util import dt as dt_util
import probatio

from .const import CONF_PEOPLE, DOMAIN
from .coordinator import get_store
from .errors import ChoreError
from .household import Household
from .models import Data


class DustbunnyConfigFlow(ConfigFlow, domain=DOMAIN):
    """Handle setting up the household."""

    VERSION = 1

    async def async_step_user(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Make a home with the people who clean there."""
        errors: dict[str, str] = {}
        if user_input is not None:
            household = Household(Data(), dt_util.now)
            try:
                home = household.add_home(user_input[CONF_NAME])
                for entity_id in user_input.get(CONF_PEOPLE, []):
                    if state := self.hass.states.get(entity_id):
                        household.add_person(
                            home,
                            state.name[:30],
                            user_id=state.attributes.get("user_id"),
                        )
            except ChoreError:
                errors[CONF_NAME] = "invalid_name"
            else:
                await get_store(self.hass).async_save(household.data.dump())
                return self.async_create_entry(title=home.name, data={})

        signed_in = [
            state.entity_id
            for state in self.hass.states.async_all(PERSON_DOMAIN)
            if state.attributes.get("user_id")
        ]
        schema = probatio.Schema(
            {
                probatio.Required(CONF_NAME): TextSelector(),
                probatio.Optional(CONF_PEOPLE): EntitySelector(
                    EntitySelectorConfig(domain=PERSON_DOMAIN, multiple=True)
                ),
            }
        )
        suggested = user_input or {
            CONF_NAME: self.hass.config.location_name,
            CONF_PEOPLE: signed_in,
        }
        return self.async_show_form(
            step_id="user",
            data_schema=self.add_suggested_values_to_schema(schema, suggested),
            errors=errors,
        )
