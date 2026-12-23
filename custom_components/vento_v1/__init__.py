"""Blauberg/Vents Vento Expert units on the local EcoVent v1 UDP protocol."""
from __future__ import annotations

from homeassistant.const import CONF_IP_ADDRESS, CONF_PORT, Platform
from homeassistant.core import HomeAssistant

from .api import VentoClient
from .coordinator import VentoConfigEntry, VentoCoordinator

PLATFORMS = [Platform.BINARY_SENSOR, Platform.FAN, Platform.SENSOR, Platform.SWITCH]


async def async_setup_entry(hass: HomeAssistant, entry: VentoConfigEntry) -> bool:
    client = VentoClient(entry.data[CONF_IP_ADDRESS], entry.data[CONF_PORT])
    coordinator = VentoCoordinator(hass, entry, client)
    # Raises ConfigEntryNotReady if the unit is silent, so HA retries with backoff.
    await coordinator.async_config_entry_first_refresh()
    entry.runtime_data = coordinator
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: VentoConfigEntry) -> bool:
    return await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
