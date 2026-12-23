"""Fan entity: power, speed 1-3 and airflow direction as preset mode."""
from __future__ import annotations

import math
from typing import Any

from homeassistant.components.fan import FanEntity, FanEntityFeature
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.util.percentage import (
    percentage_to_ranged_value,
    ranged_value_to_percentage,
)

from .const import PRESET_MODES
from .coordinator import VentoConfigEntry, VentoCoordinator
from .entity import VentoEntity

SPEED_RANGE = (1, 3)


async def async_setup_entry(
    hass: HomeAssistant, entry: VentoConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    async_add_entities([VentoFan(entry.runtime_data)])


class VentoFan(VentoEntity, FanEntity):
    _attr_supported_features = (
        FanEntityFeature.SET_SPEED
        | FanEntityFeature.PRESET_MODE
        | FanEntityFeature.TURN_ON
        | FanEntityFeature.TURN_OFF
    )
    _attr_speed_count = 3
    _attr_preset_modes = PRESET_MODES
    _attr_translation_key = "ventilation"
    _attr_name = None

    def __init__(self, coordinator: VentoCoordinator) -> None:
        super().__init__(coordinator, "fan")

    @property
    def is_on(self) -> bool | None:
        return self.coordinator.data.is_on

    @property
    def percentage(self) -> int | None:
        data = self.coordinator.data
        if not data.is_on:
            return 0
        if data.speed == 4:  # manual speed set in the app, 0-255
            return round(data.manual_speed / 255 * 100)
        return ranged_value_to_percentage(SPEED_RANGE, data.speed)

    @property
    def preset_mode(self) -> str | None:
        airflow = self.coordinator.data.airflow
        return PRESET_MODES[airflow] if 0 <= airflow < len(PRESET_MODES) else None

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        data = self.coordinator.data
        return {"speed_level": data.speed, "manual_speed": data.manual_speed}

    async def async_turn_on(
        self, percentage: int | None = None, preset_mode: str | None = None, **kwargs: Any
    ) -> None:
        client = self.coordinator.client
        if not self.coordinator.data.is_on:
            await client.set_power(True)
        speed = (
            math.ceil(percentage_to_ranged_value(SPEED_RANGE, percentage)) if percentage else None
        )
        airflow = PRESET_MODES.index(preset_mode) if preset_mode else None
        if speed is not None and airflow is not None:
            await client.set_speed_and_airflow(speed, airflow)
        elif speed is not None:
            await client.set_speed(speed)
        elif airflow is not None:
            await client.set_airflow(airflow)
        await self.coordinator.async_request_refresh()

    async def async_turn_off(self, **kwargs: Any) -> None:
        await self.coordinator.client.set_power(False)
        await self.coordinator.async_request_refresh()

    async def async_set_percentage(self, percentage: int) -> None:
        if percentage == 0:
            await self.async_turn_off()
            return
        await self.async_turn_on(percentage=percentage)

    async def async_set_preset_mode(self, preset_mode: str) -> None:
        await self.coordinator.client.set_airflow(PRESET_MODES.index(preset_mode))
        await self.coordinator.async_request_refresh()
