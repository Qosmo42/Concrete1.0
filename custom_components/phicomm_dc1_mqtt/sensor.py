"""DC1 energy and diagnostic sensors."""

from dataclasses import dataclass
from typing import Any

from homeassistant.components.sensor import (
    RestoreSensor,
    SensorEntity,
    SensorEntityDescription,
)
from homeassistant.components.sensor import SensorDeviceClass as DeviceClass
from homeassistant.components.sensor import SensorStateClass as StateClass
from homeassistant.const import EntityCategory

from .const import finite_float
from .entity import DC1Entity


@dataclass(frozen=True, kw_only=True)
class DC1SensorDescription(SensorEntityDescription):
    """Use the payload field as key and a stable entity ID suffix."""

    suffix: str


def _measurement(key, name, unit, device_class, digits=None, *, suffix=None):
    return DC1SensorDescription(
        key=key,
        suffix=suffix or key,
        name=name,
        native_unit_of_measurement=unit,
        device_class=device_class,
        state_class=StateClass.MEASUREMENT,
        suggested_display_precision=digits,
    )


def _energy(key, name, state_class):
    return DC1SensorDescription(
        key=key,
        suffix=f"{key}_energy",
        name=name,
        native_unit_of_measurement="kWh",
        device_class=DeviceClass.ENERGY,
        state_class=state_class,
        suggested_display_precision=3,
    )


ENERGY_SENSORS = (
    _measurement("voltage", "Voltage", "V", DeviceClass.VOLTAGE),
    _measurement("current", "Current", "A", DeviceClass.CURRENT, 3),
    _measurement("power", "Power", "W", DeviceClass.POWER, 0),
    _energy("total", "Total energy", StateClass.TOTAL_INCREASING),
    _energy("today", "Today energy", StateClass.TOTAL_INCREASING),
    _energy("yesterday", "Yesterday energy", None),
    _measurement(
        "factor",
        "Power factor",
        None,
        DeviceClass.POWER_FACTOR,
        2,
        suffix="power_factor",
    ),
    _measurement(
        "apparent_power", "Apparent power", "VA", DeviceClass.APPARENT_POWER, 0
    ),
    _measurement(
        "reactive_power", "Reactive power", "var", DeviceClass.REACTIVE_POWER, 0
    ),
    DC1SensorDescription(
        key="starttime",
        suffix="start_time",
        name="Start time",
        icon="mdi:clock",
        entity_category=EntityCategory.DIAGNOSTIC,
    ),
)

DIAGNOSTIC_SENSORS = (
    DC1SensorDescription(
        key="rssi",
        suffix="rssi",
        name="RSSI",
        native_unit_of_measurement="dBm",
        device_class=DeviceClass.SIGNAL_STRENGTH,
        state_class=StateClass.MEASUREMENT,
        entity_category=EntityCategory.DIAGNOSTIC,
    ),
    DC1SensorDescription(
        key="ip",
        suffix="ip",
        name="IP address",
        icon="mdi:ip-network",
        entity_category=EntityCategory.DIAGNOSTIC,
    ),
    DC1SensorDescription(
        key="uptime",
        suffix="uptime",
        name="Uptime",
        native_unit_of_measurement="s",
        device_class=DeviceClass.DURATION,
        entity_category=EntityCategory.DIAGNOSTIC,
        entity_registry_enabled_default=False,
    ),
    DC1SensorDescription(
        key="freeMem",
        suffix="free_memory",
        name="Free memory",
        native_unit_of_measurement="B",
        device_class=DeviceClass.DATA_SIZE,
        entity_category=EntityCategory.DIAGNOSTIC,
        entity_registry_enabled_default=False,
    ),
)


async def async_setup_entry(hass, entry, async_add_entities):
    """Add the energy and diagnostic sensors before subscribing to MQTT."""
    async_add_entities(
        (DC1RestoringSensor if description.key in {"total", "today"} else DC1Sensor)(
            entry.runtime_data, description
        )
        for description in (*ENERGY_SENSORS, *DIAGNOSTIC_SENSORS)
    )


class DC1Sensor(DC1Entity, SensorEntity):
    """Publish validated values held by the entry runtime."""

    entity_description: DC1SensorDescription

    def __init__(self, runtime, description):
        self.entity_description = description
        super().__init__(
            runtime,
            f"sensor.{runtime.uid}_{description.suffix}",
            f"{runtime.uid}_sensor_{description.key}",
        )

    @property
    def native_value(self) -> Any:
        return self.runtime.values.get(self.entity_description.key)


class DC1RestoringSensor(DC1Sensor, RestoreSensor):
    """Carry forward the last native kWh value under the preserved registry ID."""

    async def async_added_to_hass(self):
        await super().async_added_to_hass()
        key = self.entity_description.key
        if key in self.runtime.values:
            return
        if (data := await self.async_get_last_sensor_data()) is not None:
            if data.native_unit_of_measurement != "kWh":
                return
            value = finite_float(data.native_value)
        else:
            state = await self.async_get_last_state()
            if state is None or state.attributes.get("unit_of_measurement") != "kWh":
                return
            value = finite_float(state.state)
        if value is not None and value >= 0:
            self.runtime.values[key] = value
