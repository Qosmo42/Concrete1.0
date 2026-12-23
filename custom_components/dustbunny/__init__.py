"""Dustbunny: share the cleaning at home, one small chore at a time."""

from __future__ import annotations

from homeassistant.const import Platform
from homeassistant.core import HomeAssistant
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.typing import ConfigType

from .const import DOMAIN
from .coordinator import DustbunnyConfigEntry, DustbunnyCoordinator, get_store
from .notifications import async_listen
from .panel import async_add_panel, async_remove_panel, async_serve_panel
from .services import async_setup_services
from .websocket_api import async_setup_websocket_api

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)

PLATFORMS = [
    Platform.CALENDAR,
    Platform.EVENT,
    Platform.SENSOR,
    Platform.SWITCH,
    Platform.TODO,
]


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Set up what exists once: actions, commands and the app's files."""
    async_setup_services(hass)
    async_setup_websocket_api(hass)
    await async_serve_panel(hass)
    return True


async def async_setup_entry(hass: HomeAssistant, entry: DustbunnyConfigEntry) -> bool:
    """Set up the household."""
    coordinator = DustbunnyCoordinator(hass, entry)
    await coordinator.async_config_entry_first_refresh()
    entry.runtime_data = coordinator
    coordinator.async_start()
    async_listen(hass, entry)
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    await async_add_panel(hass)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: DustbunnyConfigEntry) -> bool:
    """Unload the household."""
    unloaded = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
    if unloaded:
        async_remove_panel(hass)
        await entry.runtime_data.async_save()
    return unloaded


async def async_remove_entry(hass: HomeAssistant, entry: DustbunnyConfigEntry) -> None:
    """Delete the household's data."""
    await get_store(hass).async_remove()
