"""Base entity for Vento v1."""
from __future__ import annotations

from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import DOMAIN
from .coordinator import VentoCoordinator


class VentoEntity(CoordinatorEntity[VentoCoordinator]):
    _attr_has_entity_name = True

    def __init__(self, coordinator: VentoCoordinator, key: str) -> None:
        super().__init__(coordinator)
        client = coordinator.client
        self._attr_unique_id = f"{DOMAIN}_{client.host}_{client.port}_{key}"
        self._attr_device_info = coordinator.device_info
