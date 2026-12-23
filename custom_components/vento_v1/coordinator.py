"""Polling coordinator for one Vento v1 unit."""
from __future__ import annotations

import logging

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed

from .api import VentoClient, VentoError, VentoStatus
from .const import DOMAIN, MAX_FAILED_POLLS, SCAN_INTERVAL

_LOGGER = logging.getLogger(__name__)


class VentoCoordinator(DataUpdateCoordinator[VentoStatus]):
    """Reads one unit and keeps the last good status through short outages."""

    def __init__(self, hass: HomeAssistant, entry: ConfigEntry, client: VentoClient) -> None:
        super().__init__(
            hass,
            _LOGGER,
            config_entry=entry,
            name=f"{DOMAIN} {client.host}",
            update_interval=SCAN_INTERVAL,
        )
        self.client = client
        self._failed_polls = 0

    @property
    def device_info(self) -> DeviceInfo:
        return DeviceInfo(
            identifiers={(DOMAIN, f"{self.client.host}:{self.client.port}")},
            manufacturer="Blauberg / Vents",
            model="Vento Expert (EcoVent v1)",
            name=self.config_entry.title,
        )

    async def _async_update_data(self) -> VentoStatus:
        try:
            status = await self.client.get_status()
        except VentoError as err:
            self._failed_polls += 1
            if self.data is not None and self._failed_polls < MAX_FAILED_POLLS:
                _LOGGER.debug(
                    "%s: poll %d failed, keeping last status: %s",
                    self.client.host, self._failed_polls, err,
                )
                return self.data
            raise UpdateFailed(str(err)) from err
        self._failed_polls = 0
        return status


VentoConfigEntry = ConfigEntry[VentoCoordinator]
