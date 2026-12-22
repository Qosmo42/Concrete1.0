"""Relay switches for Phicomm DC1."""

from homeassistant.components.switch import SwitchDeviceClass, SwitchEntity

from .const import CHANNELS
from .entity import DC1Entity


async def async_setup_entry(hass, entry, async_add_entities):
    """Add the strip's master switch and three outlets."""
    async_add_entities(DC1Switch(entry.runtime_data, channel) for channel in CHANNELS)


class DC1Switch(DC1Entity, SwitchEntity):
    """Update relay state only from the firmware's stat topic."""

    _attr_device_class = SwitchDeviceClass.OUTLET
    _attr_icon = "mdi:power-socket-eu"

    def __init__(self, runtime, channel):
        super().__init__(
            runtime,
            f"switch.{runtime.uid}_switch_{channel}",
            f"{runtime.uid}_sw_{channel:02d}",
        )
        self._channel = channel
        self._attr_name = (
            "Main switch and USB" if channel == 1 else f"Outlet {channel - 1}"
        )

    @property
    def is_on(self) -> bool | None:
        return self.runtime.relays.get(self._channel)

    async def async_turn_on(self, **kwargs):
        await self.runtime.async_set_relay(self._channel, True)

    async def async_turn_off(self, **kwargs):
        await self.runtime.async_set_relay(self._channel, False)
