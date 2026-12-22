"""Common DC1 entity behavior."""

from homeassistant.core import callback
from homeassistant.helpers.entity import Entity


class DC1Entity(Entity):
    """Listen to entry updates and display a fixed integration-suggested ID."""

    _attr_should_poll = False
    _attr_has_entity_name = True

    def __init__(self, runtime, entity_id: str, unique_id: str):
        self.runtime = runtime
        self.entity_id = entity_id
        self._attr_unique_id = unique_id
        self._attr_device_info = runtime.device_info

    @property
    def available(self) -> bool:
        return self.runtime.available

    async def async_added_to_hass(self):
        await super().async_added_to_hass()
        self.async_on_remove(self.runtime.add_listener(self._async_update))

    @callback
    def _async_update(self):
        self.async_write_ha_state()
