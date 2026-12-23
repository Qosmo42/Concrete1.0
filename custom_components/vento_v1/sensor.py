"""Sensors: humidity, operation mode, raw countdown (diagnostic)."""
from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from homeassistant.components.sensor import (
    SensorDeviceClass,
    SensorEntity,
    SensorEntityDescription,
    SensorStateClass,
)
from homeassistant.const import PERCENTAGE, EntityCategory
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .api import VentoStatus
from .const import OPERATION_MODES
from .coordinator import VentoConfigEntry, VentoCoordinator
from .entity import VentoEntity


@dataclass(frozen=True, kw_only=True)
class VentoSensorDescription(SensorEntityDescription):
    value_fn: Callable[[VentoStatus], Any]


SENSORS: tuple[VentoSensorDescription, ...] = (
    VentoSensorDescription(
        key="humidity",
        device_class=SensorDeviceClass.HUMIDITY,
        state_class=SensorStateClass.MEASUREMENT,
        native_unit_of_measurement=PERCENTAGE,
        value_fn=lambda d: d.humidity,
    ),
    VentoSensorDescription(
        key="operation_mode",
        translation_key="operation_mode",
        device_class=SensorDeviceClass.ENUM,
        options=[*OPERATION_MODES.values(), "unknown"],
        value_fn=lambda d: OPERATION_MODES.get(d.operation_mode, "unknown")
        if d.operation_mode is not None
        else None,
    ),
    VentoSensorDescription(
        # Byte order of the 3-byte timer is not documented well enough to
        # convert, so the raw bytes are shown until a running timer is seen.
        key="countdown_raw",
        translation_key="countdown_raw",
        entity_category=EntityCategory.DIAGNOSTIC,
        entity_registry_enabled_default=False,
        value_fn=lambda d: d.countdown.hex(" ") if d.countdown is not None else None,
    ),
)


async def async_setup_entry(
    hass: HomeAssistant, entry: VentoConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    async_add_entities(VentoSensor(entry.runtime_data, d) for d in SENSORS)


class VentoSensor(VentoEntity, SensorEntity):
    entity_description: VentoSensorDescription

    def __init__(self, coordinator: VentoCoordinator, description: VentoSensorDescription) -> None:
        super().__init__(coordinator, description.key)
        self.entity_description = description

    @property
    def native_value(self) -> Any:
        return self.entity_description.value_fn(self.coordinator.data)
