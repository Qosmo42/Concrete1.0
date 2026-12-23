"""Vacation mode for each home."""

from __future__ import annotations

from datetime import date
from typing import Any

from homeassistant.components.switch import SwitchEntity
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from . import logic
from .coordinator import DustbunnyConfigEntry
from .entity import HomeEntity, async_add_for_each, each_home

PARALLEL_UPDATES = 0


async def async_setup_entry(
    hass: HomeAssistant,
    entry: DustbunnyConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Set up the switches."""
    coordinator = entry.runtime_data
    async_add_for_each(
        entry,
        async_add_entities,
        each_home,
        lambda home, _: [VacationSwitch(coordinator, home, "vacation")],
    )


class VacationSwitch(HomeEntity, SwitchEntity):
    """While on, nothing gets dirty and no streak breaks."""

    @property
    def is_on(self) -> bool:
        """Return if the home is on vacation today."""
        return self.home.paused

    async def async_start_vacation(
        self, start: date | None = None, end: date | None = None
    ) -> None:
        """Start or plan a vacation, optionally with the day of return."""
        self.coordinator.async_act(
            self.coordinator.actor_for(self._context, self.home_id),
            "vacation.start",
            {
                "start": logic.day_of(start) if start else None,
                "end": logic.day_of(end) if end else None,
            },
        )

    async def async_turn_on(self, **kwargs: Any) -> None:
        """Start a vacation that lasts until it is turned off."""
        if not self.is_on:
            await self.async_start_vacation()

    async def async_turn_off(self, **kwargs: Any) -> None:
        """End the vacation."""
        if self.is_on:
            self.coordinator.async_act(
                self.coordinator.actor_for(self._context, self.home_id), "vacation.stop"
            )
