"""Boost switch."""
from __future__ import annotations

from typing import Any

from homeassistant.components.switch import SwitchEntity
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .coordinator import VentoConfigEntry, VentoCoordinator
from .entity import VentoEntity


async def async_setup_entry(
    hass: HomeAssistant, entry: VentoConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    async_add_entities([VentoBoost(entry.runtime_data)])


class VentoBoost(VentoEntity, SwitchEntity):
    """Boost mode. The write encoding is inferred; state is read back after."""

    _attr_translation_key = "boost"

    def __init__(self, coordinator: VentoCoordinator) -> None:
        super().__init__(coordinator, "boost")

    @property
    def is_on(self) -> bool | None:
        return self.coordinator.data.boost

    async def async_turn_on(self, **kwargs: Any) -> None:
        await self.coordinator.client.set_boost(True)
        await self.coordinator.async_request_refresh()

    async def async_turn_off(self, **kwargs: Any) -> None:
        await self.coordinator.client.set_boost(False)
        await self.coordinator.async_request_refresh()
