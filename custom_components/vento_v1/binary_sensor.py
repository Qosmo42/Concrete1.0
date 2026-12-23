"""Binary sensors: alarm, filter, boost and sensor trigger states."""
from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass

from homeassistant.components.binary_sensor import (
    BinarySensorDeviceClass,
    BinarySensorEntity,
    BinarySensorEntityDescription,
)
from homeassistant.const import EntityCategory
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .api import VentoStatus
from .coordinator import VentoConfigEntry, VentoCoordinator
from .entity import VentoEntity


def _nonzero(value: int | None) -> bool | None:
    return None if value is None else value != 0


@dataclass(frozen=True, kw_only=True)
class VentoBinaryDescription(BinarySensorEntityDescription):
    value_fn: Callable[[VentoStatus], bool | None]


BINARY_SENSORS: tuple[VentoBinaryDescription, ...] = (
    VentoBinaryDescription(
        key="alarm",
        translation_key="alarm",
        device_class=BinarySensorDeviceClass.PROBLEM,
        value_fn=lambda d: _nonzero(d.alarm),
    ),
    VentoBinaryDescription(
        key="filter",
        translation_key="filter",
        device_class=BinarySensorDeviceClass.PROBLEM,
        value_fn=lambda d: _nonzero(d.filter_eol),
    ),
    VentoBinaryDescription(
        key="humidity_trigger",
        translation_key="humidity_trigger",
        entity_category=EntityCategory.DIAGNOSTIC,
        entity_registry_enabled_default=False,
        value_fn=lambda d: _nonzero(d.humidity_sensor_status),
    ),
    VentoBinaryDescription(
        key="relay_trigger",
        translation_key="relay_trigger",
        entity_category=EntityCategory.DIAGNOSTIC,
        entity_registry_enabled_default=False,
        value_fn=lambda d: _nonzero(d.relay_sensor_status),
    ),
    VentoBinaryDescription(
        key="analog_trigger",
        translation_key="analog_trigger",
        entity_category=EntityCategory.DIAGNOSTIC,
        entity_registry_enabled_default=False,
        value_fn=lambda d: _nonzero(d.analog_sensor_status),
    ),
)


async def async_setup_entry(
    hass: HomeAssistant, entry: VentoConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    async_add_entities(VentoBinarySensor(entry.runtime_data, d) for d in BINARY_SENSORS)


class VentoBinarySensor(VentoEntity, BinarySensorEntity):
    entity_description: VentoBinaryDescription

    def __init__(self, coordinator: VentoCoordinator, description: VentoBinaryDescription) -> None:
        super().__init__(coordinator, description.key)
        self.entity_description = description

    @property
    def is_on(self) -> bool | None:
        return self.entity_description.value_fn(self.coordinator.data)
